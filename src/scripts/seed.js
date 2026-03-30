import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import { upsertMentorEmbedding, buildMentorContent } from "../services/embeddings.js";
import dotenv from "dotenv";

dotenv.config();
const prisma = new PrismaClient();

// Seed data
const ADMIN = {
  email: "admin@mentorque.com",
  password: "admin123",
  name: "Admin User",
};

const MENTORS = [
  {
    name: "Priya Sharma",
    email: "priya@mentorque.com",
    password: "mentor123",
    tags: ["big-tech", "senior-dev", "tech", "india"],
    description: "Ex-Google SWE, 8 years backend engineering experience. Passionate about system design and career growth.",
  },
  {
    name: "James O'Brien",
    email: "james@mentorque.com",
    password: "mentor123",
    tags: ["good-communication", "ireland", "non-tech", "career-coach"],
    description: "Career coach and ex-LinkedIn recruiter. Specialized in job market guidance and interview prep.",
  },
  {
    name: "Rahul Verma",
    email: "rahul@mentorque.com",
    password: "mentor123",
    tags: ["big-tech", "tech", "india", "senior-dev"],
    description: "Ex-Amazon principal engineer. Expert in distributed systems and technical leadership.",
  },
  {
    name: "Sarah Chen",
    email: "sarah@mentorque.com",
    password: "mentor123",
    tags: ["public-company", "tech", "good-communication"],
    description: "Staff engineer at Stripe. Love helping engineers transition to senior roles.",
  },
  {
    name: "Michael Adeyemi",
    email: "michael@mentorque.com",
    password: "mentor123",
    tags: ["good-communication", "non-tech", "ireland", "mock-interview"],
    description: "Mock interview specialist and ex-Meta HR. Helped 500+ engineers land their dream jobs.",
  },
];

const USERS = [
  {
    name: "Alex Kumar",
    email: "alex@user.com",
    password: "user123",
    tags: ["tech", "asks-a-lot-of-questions"],
    description: "Software engineer looking to transition to big tech. Need help with resume and system design.",
  },
  {
    name: "Emily Watson",
    email: "emily@user.com",
    password: "user123",
    tags: ["tech", "asks-a-lot-of-questions"],
    description: "Recent CS grad. Struggling with job applications and interview anxiety.",
  },
  {
    name: "David Park",
    email: "david@user.com",
    password: "user123",
    tags: ["tech", "asks-a-lot-of-questions"],
    description: "Mid-level engineer wanting to level up to senior. Need resume review and career advice.",
  },
  {
    name: "Sophie Martin",
    email: "sophie@user.com",
    password: "user123",
    tags: ["non-tech", "good-communication"],
    description: "Product manager transitioning to tech. Need guidance on breaking into the industry.",
  },
  {
    name: "Ryan O'Connor",
    email: "ryan@user.com",
    password: "user123",
    tags: ["non-tech", "good-communication"],
    description: "Marketing professional exploring tech careers. Confused about which role fits me.",
  },
  {
    name: "Lisa Thompson",
    email: "lisa@user.com",
    password: "user123",
    tags: ["non-tech", "good-communication"],
    description: "HR manager looking to understand tech roles better for hiring. Need job market insights.",
  },
  {
    name: "Kevin Zhang",
    email: "kevin@user.com",
    password: "user123",
    tags: ["tech", "asks-a-lot-of-questions"],
    description: "Backend developer preparing for FAANG interviews. Need mock interviews and feedback.",
  },
  {
    name: "Anna Kowalski",
    email: "anna@user.com",
    password: "user123",
    tags: ["tech", "asks-a-lot-of-questions"],
    description: "Frontend engineer wanting to become full-stack. Need career roadmap guidance.",
  },
  {
    name: "Tom Bradley",
    email: "tom@user.com",
    password: "user123",
    tags: ["tech", "asks-a-lot-of-questions"],
    description: "DevOps engineer looking to improve system design skills. Preparing for senior interviews.",
  },
  {
    name: "Nina Patel",
    email: "nina@user.com",
    password: "user123",
    tags: ["tech", "asks-a-lot-of-questions"],
    description: "Data scientist transitioning to ML engineering. Need resume help and interview prep.",
  },
];

async function main() {
  console.log("🌱 Starting seed...");

  // Clear existing data
  console.log("🧹 Clearing existing data...");
  await prisma.meetingParticipant.deleteMany();
  await prisma.meeting.deleteMany();
  await prisma.mentorEmbedding.deleteMany();
  await prisma.availability.deleteMany();
  await prisma.user.deleteMany();

  console.log("✅ Data cleared");

  // Create admin
  console.log("👤 Creating admin...");
  const adminHash = await bcrypt.hash(ADMIN.password, 12);
  const admin = await prisma.user.create({
    data: {
      id: uuidv4(),
      name: ADMIN.name,
      email: ADMIN.email.toLowerCase(),
      password: adminHash,
      role: "ADMIN",
      timezone: "UTC",
    },
  });
  console.log(`   Created admin: ${admin.email}`);

  // Create mentors
  console.log("🧑‍🏫 Creating mentors...");
  const mentorRecords = [];
  for (const mentorData of MENTORS) {
    const hash = await bcrypt.hash(mentorData.password, 12);
    const mentor = await prisma.user.create({
      data: {
        id: uuidv4(),
        name: mentorData.name,
        email: mentorData.email.toLowerCase(),
        password: hash,
        role: "MENTOR",
        timezone: "UTC",
        tags: mentorData.tags,
        description: mentorData.description,
      },
    });
    mentorRecords.push(mentor);
    console.log(`   Created mentor: ${mentor.email}`);

    // Generate and store RAG embedding for mentor
    if (process.env.HUGGINGFACE_API_TOKEN) {
      try {
        const content = buildMentorContent(mentor);
        await upsertMentorEmbedding(mentor.id, content);
        console.log(`      ↳ Generated RAG embedding`);
      } catch (err) {
        console.log(`      ↳ Warning: Could not generate embedding: ${err.message}`);
      }
    }
  }

  // Create users
  console.log("👥 Creating users...");
  for (const userData of USERS) {
    const hash = await bcrypt.hash(userData.password, 12);
    const user = await prisma.user.create({
      data: {
        id: uuidv4(),
        name: userData.name,
        email: userData.email.toLowerCase(),
        password: hash,
        role: "USER",
        timezone: "UTC",
        tags: userData.tags,
        description: userData.description,
      },
    });
    console.log(`   Created user: ${user.email}`);
  }

  console.log("✅ Seed complete!");
  console.log("");
  console.log("📊 Summary:");
  console.log(`   1 Admin: ${ADMIN.email} / ${ADMIN.password}`);
  console.log(`   5 Mentors: password = mentor123`);
  console.log(`   10 Users: password = user123`);
  console.log("");
  console.log("🧠 RAG embeddings: Generated and stored in pgvector");
  console.log("   (Used for semantic similarity-based mentor recommendations)");
}

main()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
