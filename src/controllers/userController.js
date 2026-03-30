import { prisma } from "../lib/prisma.js";

/**
 * Update my own profile (tags and description).
 * Only users can update their own profile.
 * PATCH /api/users/me/profile
 */
export async function updateMyProfile(req, res) {
  try {
    const { tags, description } = req.body;
    const userId = req.userId;

    // Validate tags if provided
    if (tags !== undefined) {
      if (!Array.isArray(tags)) {
        return res.status(400).json({ error: "Tags must be an array" });
      }
    }

    // Validate description if provided
    if (description !== undefined && typeof description !== "string") {
      return res.status(400).json({ error: "Description must be a string" });
    }

    const updateData = {};
    if (tags !== undefined) updateData.tags = tags;
    if (description !== undefined) updateData.description = description;

    const user = await prisma.user.update({
      where: { id: userId },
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

    res.json({ user });
  } catch (error) {
    console.error("[userController] updateMyProfile error:", error.message);
    res.status(500).json({ error: "Failed to update profile" });
  }
}

/**
 * Get my own profile.
 * GET /api/users/me
 */
export async function getMyProfile(req, res) {
  try {
    const userId = req.userId;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        tags: true,
        description: true,
      },
    });

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({ user });
  } catch (error) {
    console.error("[userController] getMyProfile error:", error.message);
    res.status(500).json({ error: "Failed to fetch profile" });
  }
}
