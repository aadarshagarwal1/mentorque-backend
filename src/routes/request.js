import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { v4 as uuidv4 } from "uuid";

export const requestRoutes = Router();

// All routes require authentication
requestRoutes.use(authenticate);

/**
 * USER: Create a mentoring request
 * POST /api/requests
 */
requestRoutes.post("/", async (req, res, next) => {
  try {
    const userId = req.userId;
    const { callType, notes } = req.body;

    if (!callType) {
      return res.status(400).json({ error: "callType is required" });
    }

    const validCallTypes = ["RESUME_REVAMP", "JOB_MARKET_GUIDANCE", "MOCK_INTERVIEW"];
    if (!validCallTypes.includes(callType)) {
      return res.status(400).json({ error: "Invalid callType" });
    }

    // Check if user already has a pending request
    const existingPending = await prisma.mentoringRequest.findFirst({
      where: {
        userId,
        status: "PENDING",
      },
    });

    if (existingPending) {
      return res.status(400).json({ 
        error: "You already have a pending request. Please wait for it to be processed." 
      });
    }

    const request = await prisma.mentoringRequest.create({
      data: {
        id: uuidv4(),
        userId,
        callType,
        notes: notes?.trim() || null,
        status: "PENDING",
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
      },
    });

    res.status(201).json(request);
  } catch (e) {
    next(e);
  }
});

/**
 * USER: Get my requests
 * GET /api/requests/my
 */
requestRoutes.get("/my", async (req, res, next) => {
  try {
    const userId = req.userId;

    const requests = await prisma.mentoringRequest.findMany({
      where: { userId },
      include: {
        meeting: {
          select: {
            id: true,
            startTime: true,
            endTime: true,
            meetLink: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(requests);
  } catch (e) {
    next(e);
  }
});

/**
 * USER: Cancel a pending request
 * DELETE /api/requests/:id
 */
requestRoutes.delete("/:id", async (req, res, next) => {
  try {
    const userId = req.userId;
    const requestId = req.params.id;

    const request = await prisma.mentoringRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) {
      return res.status(404).json({ error: "Request not found" });
    }

    if (request.userId !== userId) {
      return res.status(403).json({ error: "You can only cancel your own requests" });
    }

    if (request.status !== "PENDING") {
      return res.status(400).json({ error: "Only pending requests can be cancelled" });
    }

    await prisma.mentoringRequest.update({
      where: { id: requestId },
      data: { status: "CANCELLED" },
    });

    res.json({ message: "Request cancelled successfully" });
  } catch (e) {
    next(e);
  }
});

/**
 * ADMIN: Get all requests (with filters)
 * GET /api/admin/requests?status=PENDING
 */
requestRoutes.get("/admin/requests", async (req, res, next) => {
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
    console.error("[requests.getAllRequests] Error:", e.message);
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
requestRoutes.get("/admin/requests/:id", async (req, res, next) => {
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
    next(e);
  }
});

/**
 * ADMIN: Fulfill request (create meeting and link to request)
 * POST /api/admin/requests/:id/fulfill
 */
requestRoutes.post("/admin/requests/:id/fulfill", async (req, res, next) => {
  try {
    const adminId = req.userId;
    const requestId = req.params.id;
    const { meetingId } = req.body;

    if (!meetingId) {
      return res.status(400).json({ error: "meetingId is required" });
    }

    // Get the request
    const request = await prisma.mentoringRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) {
      return res.status(404).json({ error: "Request not found" });
    }

    if (request.status !== "PENDING") {
      return res.status(400).json({ error: "Request is not pending" });
    }

    // Verify meeting exists and matches the request
    const meeting = await prisma.meeting.findUnique({
      where: { id: meetingId },
    });

    if (!meeting) {
      return res.status(404).json({ error: "Meeting not found" });
    }

    if (meeting.userId !== request.userId) {
      return res.status(400).json({ error: "Meeting user doesn't match request user" });
    }

    if (meeting.callType !== request.callType) {
      return res.status(400).json({ error: "Meeting call type doesn't match request" });
    }

    // Link meeting to request and update status
    const updatedRequest = await prisma.mentoringRequest.update({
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

    res.json(updatedRequest);
  } catch (e) {
    next(e);
  }
});

/**
 * ADMIN: Update request status
 * PATCH /api/admin/requests/:id/status
 */
requestRoutes.patch("/admin/requests/:id/status", async (req, res, next) => {
  try {
    const requestId = req.params.id;
    const { status } = req.body;

    const validStatuses = ["PENDING", "MATCHED", "SCHEDULED", "COMPLETED", "CANCELLED"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }

    const request = await prisma.mentoringRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) {
      return res.status(404).json({ error: "Request not found" });
    }

    const updatedRequest = await prisma.mentoringRequest.update({
      where: { id: requestId },
      data: { status },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        meeting: {
          select: {
            id: true,
            startTime: true,
            endTime: true,
            meetLink: true,
          },
        },
      },
    });

    res.json(updatedRequest);
  } catch (e) {
    next(e);
  }
});
