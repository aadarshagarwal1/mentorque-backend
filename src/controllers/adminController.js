import bcrypt from "bcryptjs";
import { DateTime } from "luxon";
import { prisma } from "../lib/prisma.js";
import { v4 as uuidv4 } from "uuid";
import { isPastTime } from "../utils/time.js";
import {
  findSimilarMentors,
  syncAllMentorEmbeddings,
  buildMentorContent,
  upsertMentorEmbedding,
} from "../services/embeddings.js";

export async function listUsers(req, res, next) {
  try {
    const users = await prisma.user.findMany({
      where: { role: "USER" },
      select: { id: true, name: true, email: true, timezone: true, createdAt: true },
      orderBy: { name: "asc" },
    });
    res.json(users);
  } catch (e) {
    next(e);
  }
}

export async function listMentors(req, res, next) {
  try {
    const mentors = await prisma.user.findMany({
      where: { role: "MENTOR" },
      select: { id: true, name: true, email: true, timezone: true, createdAt: true },
      orderBy: { name: "asc" },
    });
    res.json(mentors);
  } catch (e) {
    next(e);
  }
}

export async function createUser(req, res, next) {
  try {
    const { name, email, password, role } = req.body;
    if (!email?.trim() || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters" });
    }
    if (!role || !["USER", "MENTOR"].includes(role)) {
      return res.status(400).json({ error: "Role must be USER or MENTOR" });
    }
    const existing = await prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
    if (existing) {
      return res.status(409).json({ error: "Email already registered" });
    }
    const displayName = name?.trim() || email.trim().split("@")[0] || "User";
    const hashed = await bcrypt.hash(password, 12);
    const user = await prisma.user.create({
      data: {
        id: uuidv4(),
        name: displayName,
        email: email.trim().toLowerCase(),
        password: hashed,
        role,
        timezone: "UTC",
      },
      select: { id: true, name: true, email: true, role: true, timezone: true, createdAt: true },
    });
    res.status(201).json(user);
  } catch (e) {
    next(e);
  }
}

export async function getAvailabilityForUser(req, res, next) {
  try {
    const { userId } = req.params;
    const { weekStart } = req.query;
    const weekStartDate = weekStart ? new Date(weekStart) : getWeekStart(new Date());
    weekStartDate.setUTCHours(0, 0, 0, 0);

    const dates = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStartDate);
      d.setUTCDate(weekStartDate.getUTCDate() + i);
      dates.push(d.toISOString().slice(0, 10));
    }

    const slots = await prisma.availability.findMany({
      where: {
        OR: [
          { userId, role: "USER" },
          { mentorId: userId, role: "MENTOR" },
        ],
        date: { gte: weekStartDate, lt: new Date(weekStartDate.getTime() + 7 * 24 * 60 * 60 * 1000) },
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });

    const byDate = {};
    dates.forEach((d) => (byDate[d] = []));
    slots.forEach((s) => {
      const d = s.date.toISOString().slice(0, 10);
      if (!byDate[d]) byDate[d] = [];
      byDate[d].push({
        id: s.id,
        startTime: s.startTime.toISOString(),
        endTime: s.endTime.toISOString(),
      });
    });

    res.json({
      weekStart: weekStartDate.toISOString().slice(0, 10),
      dates,
      availability: byDate,
    });
  } catch (e) {
    next(e);
  }
}

function getWeekStart(date) {
  const d = new Date(date);
  const day = d.getUTCDay();
  const diff = d.getUTCDate() - day + (day === 0 ? -6 : 1);
  d.setUTCDate(diff);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

export async function getOverlappingSlots(req, res, next) {
  try {
    const { userId } = req.params;
    const { startTime, endTime } = req.query;
    if (!startTime || !endTime) {
      return res.status(400).json({ error: "startTime and endTime required" });
    }
    const start = new Date(startTime);
    const end = new Date(endTime);

    const slots = await prisma.availability.findMany({
      where: {
        OR: [
          { userId, role: "USER" },
          { mentorId: userId, role: "MENTOR" },
        ],
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });

    const overlapping = slots.filter((s) =>
      rangesOverlap(start, end, s.startTime, s.endTime)
    );

    res.json(overlapping);
  } catch (e) {
    next(e);
  }
}

export async function scheduleMeeting(req, res, next) {
  try {
    const adminId = req.userId;
    const { title, startTime, endTime, date, timezone, participantEmails, callType, userId, mentorId } = req.body;

    if (!title?.trim()) {
      return res.status(400).json({ error: "title is required" });
    }

    if (!callType) {
      return res.status(400).json({ error: "callType is required" });
    }

    const validCallTypes = ["RESUME_REVAMP", "JOB_MARKET_GUIDANCE", "MOCK_INTERVIEW"];
    if (!validCallTypes.includes(callType)) {
      return res.status(400).json({ error: "Invalid callType" });
    }

    if (!userId || !mentorId) {
      return res.status(400).json({ error: "userId and mentorId are required" });
    }

    let start;
    let end;
    /** IANA timezone for Google Calendar (e.g. "Asia/Kolkata" or "UTC"). DB always stores UTC. */
    let requestTimezone = "UTC";

    if (date && timezone && typeof startTime === "string" && typeof endTime === "string" && /^\d{2}:\d{2}$/.test(startTime) && /^\d{2}:\d{2}$/.test(endTime)) {
      const startDt = DateTime.fromFormat(`${date} ${startTime}`, "dd-MM-yyyy HH:mm", { zone: timezone });
      const endDt = DateTime.fromFormat(`${date} ${endTime}`, "dd-MM-yyyy HH:mm", { zone: timezone });
      if (!startDt.isValid || !endDt.isValid) {
        return res.status(400).json({ error: "Invalid date or time. Use dd-MM-yyyy and HH:mm in the selected timezone." });
      }
      start = startDt.toJSDate();
      end = endDt.toJSDate();
      requestTimezone = timezone;
    } else if (startTime && endTime) {
      start = new Date(startTime);
      end = new Date(endTime);
    } else {
      return res.status(400).json({ error: "startTime and endTime are required (or date, startTime, endTime, timezone)." });
    }

    if (start >= end) {
      return res.status(400).json({ error: "endTime must be after startTime" });
    }
    if (isPastTime(start)) {
      return res.status(400).json({ error: "Cannot schedule meeting in the past" });
    }

    // Fetch user and mentor emails for participants
    const [user, mentor] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { email: true } }),
      prisma.user.findUnique({ where: { id: mentorId }, select: { email: true } }),
    ]);

    if (!user || !mentor) {
      return res.status(400).json({ error: "Invalid userId or mentorId" });
    }

    const emails = [user.email, mentor.email];

    // Create meeting in DB first
    const meeting = await prisma.meeting.create({
      data: {
        id: uuidv4(),
        adminId,
        userId,
        mentorId,
        callType,
        title: title.trim(),
        startTime: start,
        endTime: end,
        meetLink: null,
        calendarEventId: null,
        googleEventId: null,
      },
    });

    // Add participants
    await prisma.meetingParticipant.createMany({
      data: emails.map((email) => ({
        id: uuidv4(),
        meetingId: meeting.id,
        email,
      })),
      skipDuplicates: true,
    });

    // Create Google Calendar event + Meet link (optional, don't fail if this breaks)
    let meetLink = null;
    let googleEventId = null;
    try {
      const created = await createCalendarEventWithMeet({
        title: title.trim(),
        startTime: start,
        endTime: end,
        attendeeEmails: emails,
        timezone: requestTimezone,
      });
      meetLink = created.meetLink ?? null;
      googleEventId = created.eventId ?? null;
      if (meetLink || googleEventId) {
        await prisma.meeting.update({
          where: { id: meeting.id },
          data: {
            ...(meetLink && { meetLink }),
            ...(googleEventId && { googleEventId }),
            ...(googleEventId && { calendarEventId: googleEventId }),
          },
        });
      }
    } catch (err) {
      console.error("[scheduleMeeting] Google Calendar/Meet API failed (meeting already saved). Meet link will be null.", err?.message || err);
    }

    const withParticipants = await prisma.meeting.findUnique({
      where: { id: meeting.id },
      include: { participants: true },
    });

    res.status(201).json({ ...withParticipants, meetLink: withParticipants.meetLink ?? meetLink });
  } catch (e) {
    next(e);
  }
}

/**
 * Update mentor metadata (tags and description).
 * PATCH /api/admin/mentors/:id/metadata
 */
export async function updateMentorMetadata(req, res, next) {
  try {
    const { id } = req.params;
    const { tags, description } = req.body;

    const mentor = await prisma.user.findUnique({
      where: { id },
      where: { role: "MENTOR" },
    });

    if (!mentor) {
      return res.status(404).json({ error: "Mentor not found" });
    }

    const updateData = {};
    if (tags !== undefined) updateData.tags = tags;
    if (description !== undefined) updateData.description = description;

    const updatedMentor = await prisma.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        tags: true,
        description: true,
      },
    });

    // Regenerate embedding for this mentor
    const content = buildMentorContent(updatedMentor);
    await upsertMentorEmbedding(id, content);

    res.json({ mentor: updatedMentor });
  } catch (e) {
    next(e);
  }
}

/**
 * Update user metadata (tags and description) - admin can edit.
 * PATCH /api/admin/users/:id/metadata
 */
export async function updateUserMetadata(req, res, next) {
  try {
    const { id } = req.params;
    const { tags, description } = req.body;

    const user = await prisma.user.findUnique({
      where: { id },
    });

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const updateData = {};
    if (tags !== undefined) updateData.tags = tags;
    if (description !== undefined) updateData.description = description;

    const updatedUser = await prisma.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        tags: true,
        description: true,
      },
    });

    res.json({ user: updatedUser });
  } catch (e) {
    next(e);
  }
}

/**
 * Get mentor recommendations using RAG.
 * GET /api/admin/recommend?userId=&callType=
 */
export async function recommendMentors(req, res, next) {
  try {
    const { userId, callType } = req.query;

    if (!userId || !callType) {
      return res.status(400).json({ error: "userId and callType are required" });
    }

    // Validate callType
    const validCallTypes = ["RESUME_REVAMP", "JOB_MARKET_GUIDANCE", "MOCK_INTERVIEW"];
    if (!validCallTypes.includes(callType)) {
      return res.status(400).json({ error: "Invalid callType" });
    }

    // Fetch user profile
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        tags: true,
        description: true,
      },
    });

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    // Build query text based on call type and user profile
    let queryText = buildRecommendationQuery(user, callType);

    // Get similar mentors via RAG
    const similarMentors = await findSimilarMentors(queryText, 5);

    // Fetch full mentor details for each result
    const mentorDetails = await Promise.all(
      similarMentors.map(async (result) => {
        const mentor = await prisma.user.findUnique({
          where: { id: result.mentorId },
          select: {
            id: true,
            name: true,
            email: true,
            tags: true,
            description: true,
          },
        });
        return {
          ...mentor,
          similarityScore: result.similarity,
          content: result.content,
        };
      })
    );

    res.json({ recommendations: mentorDetails, user });
  } catch (e) {
    next(e);
  }
}

/**
 * Build query text for RAG based on user profile and call type.
 */
function buildRecommendationQuery(user, callType) {
  const userTags = user.tags?.join(", ") || "none";
  const userDesc = user.description || "no description";

  let callTypeContext = "";
  if (callType === "RESUME_REVAMP") {
    callTypeContext = "Looking for a mentor from big tech companies for resume review.";
  } else if (callType === "JOB_MARKET_GUIDANCE") {
    callTypeContext = "Looking for a mentor with good communication skills for job market guidance.";
  } else if (callType === "MOCK_INTERVIEW") {
    callTypeContext = "Looking for a mentor from the same domain for mock interview practice.";
  }

  return `User profile: ${user.name}. Tags: ${userTags}. Description: ${userDesc}. ${callTypeContext}`;
}

/**
 * Sync all mentor embeddings.
 * POST /api/admin/embed/sync
 */
export async function syncAllEmbeddings(req, res, next) {
  try {
    const count = await syncAllMentorEmbeddings();
    res.json({ success: true, count });
  } catch (e) {
    next(e);
  }
}

/**
 * Get availability overlap between user and mentor.
 * GET /api/admin/availability/overlap?userId=&mentorId=&weekStart=
 */
export async function getAvailabilityOverlap(req, res, next) {
  try {
    const { userId, mentorId, weekStart } = req.query;

    if (!userId || !mentorId) {
      return res.status(400).json({ error: "userId and mentorId are required" });
    }

    const weekStartDate = weekStart ? new Date(weekStart) : getWeekStart(new Date());
    weekStartDate.setUTCHours(0, 0, 0, 0);

    const dates = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStartDate);
      d.setUTCDate(weekStartDate.getUTCDate() + i);
      dates.push(d.toISOString().slice(0, 10));
    }

    // Fetch user availability
    const userSlots = await prisma.availability.findMany({
      where: {
        userId,
        role: "USER",
        date: { gte: weekStartDate, lt: new Date(weekStartDate.getTime() + 7 * 24 * 60 * 60 * 1000) },
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });

    // Fetch mentor availability
    const mentorSlots = await prisma.availability.findMany({
      where: {
        mentorId,
        role: "MENTOR",
        date: { gte: weekStartDate, lt: new Date(weekStartDate.getTime() + 7 * 24 * 60 * 60 * 1000) },
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });

    // Find overlapping slots
    const overlappingSlots = [];
    for (const userSlot of userSlots) {
      for (const mentorSlot of mentorSlots) {
        // Check if same date
        const userDate = userSlot.date.toISOString().slice(0, 10);
        const mentorDate = mentorSlot.date.toISOString().slice(0, 10);
        if (userDate !== mentorDate) continue;

        // Check time overlap
        const overlapStart = new Date(Math.max(userSlot.startTime.getTime(), mentorSlot.startTime.getTime()));
        const overlapEnd = new Date(Math.min(userSlot.endTime.getTime(), mentorSlot.endTime.getTime()));

        if (overlapStart < overlapEnd) {
          overlappingSlots.push({
            date: userDate,
            startTime: overlapStart.toISOString(),
            endTime: overlapEnd.toISOString(),
          });
        }
      }
    }

    res.json({
      weekStart: weekStartDate.toISOString().slice(0, 10),
      dates,
      userAvailability: userSlots.length,
      mentorAvailability: mentorSlots.length,
      overlappingSlots,
    });
  } catch (e) {
    next(e);
  }
}
