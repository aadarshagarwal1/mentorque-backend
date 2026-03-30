import { prisma } from "../lib/prisma.js";

const HF_API_URL = process.env.HUGGINGFACE_API_URL || "https://router.huggingface.co/hf-inference/models/sentence-transformers/all-MiniLM-L6-v2";

/**
 * Generate embedding for text using HuggingFace's all-MiniLM-L6-v2 model.
 * Returns a 384-dimensional vector as number[].
 */
export async function generateEmbedding(text) {
  try {
    const response = await fetch(HF_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputs: text,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`HuggingFace API error: ${response.status} ${errorText}`);
    }

    const result = await response.json();
    
    // HuggingFace returns [{ embedding: number[] }]
    if (Array.isArray(result) && result[0]?.embedding) {
      return result[0].embedding;
    }
    
    throw new Error("Unexpected response format from HuggingFace API");
  } catch (error) {
    console.error("[embeddings] generateEmbedding error:", error.message);
    throw error;
  }
}

/**
 * Upsert mentor embedding into the database.
 * Creates new or updates existing embedding for a mentor.
 */
export async function upsertMentorEmbedding(mentorId, content) {
  try {
    const embedding = await generateEmbedding(content);
    
    await prisma.mentorEmbedding.upsert({
      where: { mentorId },
      update: {
        embedding: {
          set: `[${embedding.join(",")}]`,
        },
        content,
        updatedAt: new Date(),
      },
      create: {
        mentorId,
        embedding: {
          set: `[${embedding.join(",")}]`,
        },
        content,
      },
    });
    
    console.log(`[embeddings] Upserted embedding for mentor ${mentorId}`);
  } catch (error) {
    console.error("[embeddings] upsertMentorEmbedding error:", error.message);
    throw error;
  }
}

/**
 * Find similar mentors using cosine similarity with pgvector.
 * Returns mentors ranked by similarity score (higher = more similar).
 */
export async function findSimilarMentors(queryText, limit = 5) {
  try {
    const queryEmbedding = await generateEmbedding(queryText);
    const embeddingStr = `[${queryEmbedding.join(",")}]`;
    
    // Use pgvector cosine similarity
    // 1 - (embedding <=> '[...]'::vector) gives similarity score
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
 * Useful when mentor metadata changes.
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
 * Combines name, tags, and description for embedding.
 */
export function buildMentorContent(mentor) {
  const parts = [
    mentor.name,
    mentor.tags.length > 0 ? `Tags: ${mentor.tags.join(", ")}` : "",
    mentor.description || "",
  ].filter(Boolean);
  
  return parts.join(". ");
}
