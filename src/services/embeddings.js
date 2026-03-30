import { prisma } from "../lib/prisma.js";
import { HfInference } from "@huggingface/inference";
import { randomUUID } from "crypto";

const HF_API_TOKEN = process.env.HUGGINGFACE_API_TOKEN;
// Use the new router.huggingface.co endpoint (the old api-inference is deprecated)
const hf = HF_API_TOKEN ? new HfInference(HF_API_TOKEN, { endpoint: "https://router.huggingface.co" }) : null;

/**
 * Generate embedding for text using HuggingFace's all-MiniLM-L6-v2 model.
 * Returns a 384-dimensional vector as number[].
 */
export async function generateEmbedding(text) {
  if (!hf) {
    throw new Error("HUGGINGFACE_API_TOKEN not set");
  }

  try {
    // Using @huggingface/inference client for feature extraction
    const response = await hf.featureExtraction({
      model: "sentence-transformers/all-MiniLM-L6-v2",
      inputs: text,
    });

    // Returns [0.1, 0.2, ...] - 1D array
    if (Array.isArray(response)) {
      return response;
    }

    throw new Error("Unexpected response format from HuggingFace API");
  } catch (error) {
    console.error("[embeddings] generateEmbedding error:", error.message);
    throw error;
  }
}

/**
 * Upsert mentor embedding into the database.
 */
export async function upsertMentorEmbedding(mentorId, content) {
  try {
    const embedding = await generateEmbedding(content);
    const embeddingStr = `[${embedding.join(",")}]`;
    const id = randomUUID();

    // Use raw SQL for upsert due to pgvector Unsupported type
    // Column names use snake_case as defined in schema @map
    await prisma.$executeRaw`
      INSERT INTO mentor_embeddings (id, mentor_id, embedding, content, updated_at)
      VALUES (${id}, ${mentorId}, ${embeddingStr}::vector, ${content}, NOW())
      ON CONFLICT (mentor_id) 
      DO UPDATE SET 
        embedding = ${embeddingStr}::vector,
        content = ${content},
        updated_at = NOW()
    `;

    console.log(`[embeddings] Upserted embedding for mentor ${mentorId}`);
  } catch (error) {
    console.error("[embeddings] upsertMentorEmbedding error:", error.message);
    throw error;
  }
}

/**
 * Find similar mentors using cosine similarity with pgvector.
 */
export async function findSimilarMentors(queryText, limit = 5) {
  try {
    const queryEmbedding = await generateEmbedding(queryText);
    const embeddingStr = `[${queryEmbedding.join(",")}]`;
    
    const results = await prisma.$queryRaw`
      SELECT 
        "mentorId",
        content,
        1 - (embedding <=> ${embeddingStr}::vector) AS similarity
      FROM "mentor_embeddings"
      ORDER BY similarity DESC
      LIMIT ${limit}
    `;
    
    console.log(`[embeddings] Found ${results.length} similar mentors`);
    return results;
  } catch (error) {
    console.error("[embeddings] findSimilarMentors error:", error.message);
    throw error;
  }
}

/**
 * Regenerate embeddings for all mentors.
 */
export async function syncAllMentorEmbeddings() {
  try {
    const mentors = await prisma.user.findMany({
      where: { role: "MENTOR" },
      select: {
        id: true,
        name: true,
        tags: true,
        description: true,
      },
    });
    
    let count = 0;
    for (const mentor of mentors) {
      const content = buildMentorContent(mentor);
      await upsertMentorEmbedding(mentor.id, content);
      count++;
    }
    
    console.log(`[embeddings] Synced ${count} mentor embeddings`);
    return count;
  } catch (error) {
    console.error("[embeddings] syncAllMentorEmbeddings error:", error.message);
    throw error;
  }
}

/**
 * Build searchable content string from mentor profile.
 */
export function buildMentorContent(mentor) {
  const parts = [
    mentor.name,
    mentor.tags.length > 0 ? `Tags: ${mentor.tags.join(", ")}` : "",
    mentor.description || "",
  ].filter(Boolean);
  
  return parts.join(". ");
}
