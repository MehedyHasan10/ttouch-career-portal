import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (
    !email ||
    !password ||
    password === "CHANGE_ME_BEFORE_SEED" ||
    password.length < 12
  ) {
    throw new Error(
      "Set valid ADMIN_EMAIL and ADMIN_PASSWORD (minimum 12 characters) in .env",
    );
  }

  // Create admin account if it does not exist
  await db.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      name: "TTouch Administrator",
      passwordHash: await bcrypt.hash(password, 12),
      role: "ADMIN",
    },
  });

  // Create default departments
  const departments = ["IT", "Human Resources", "Marketing", "Operations"];

  for (const name of departments) {
    await db.department.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }

  console.log("Admin and departments seeded successfully");
  console.log("Admin email:", email);
}

main()
  .catch((error) => {
    console.error("Seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
