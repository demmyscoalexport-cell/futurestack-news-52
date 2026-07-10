import { readFileSync } from "node:fs";

const checks = [
  {
    file: "app/api/user/preferences/route.ts",
    forbidden: [/\brole:\s*body\.role/, /\.update\(\s*\{[\s\S]*?\brole:/],
    message: "preferences endpoint must not write profiles.role",
  },
  {
    file: "app/account/page.tsx",
    forbidden: [
      /data:\s*\{\s*full_name:\s*data\.full_name,\s*\brole:/,
      /\brole:\s*selectedRole/,
    ],
    message: "account profile saves must store persona_role, not role",
  },
  {
    file: "app/signup/page.tsx",
    forbidden: [/data:\s*\{[^}]*\brole:\s*data\.role/],
    message: "signup metadata must not use role for persona data",
  },
  {
    file: "lib/clerk/sync-profile.ts",
    forbidden: [/role\?:/, /\bbyEmail\b/, /\{\s*role\s*\}/, /role\s*\?\?/],
    message: "Clerk sync must not import roles or claim profiles by email",
  },
];

for (const check of checks) {
  const source = readFileSync(check.file, "utf8");
  for (const pattern of check.forbidden) {
    if (pattern.test(source)) {
      throw new Error(`${check.message}: ${check.file} matched ${pattern}`);
    }
  }
}

const sqlFiles = [
  "supabase/deploy_schema.sql",
  "supabase/schema.sql",
  "supabase/complete_schema.sql",
  "supabase/complete_migration.sql",
  "supabase/complete_setup.sql",
  "supabase/migration_005_profile_role_protection.sql",
];

for (const file of sqlFiles) {
  const source = readFileSync(file, "utf8");
  if (source.includes("raw_user_meta_data->>'role'")) {
    throw new Error(`${file} copies user metadata into profiles.role`);
  }
}

const migration = readFileSync(
  "supabase/migration_005_profile_role_protection.sql",
  "utf8",
);

if (!migration.includes("protect_profile_role")) {
  throw new Error("profile role protection trigger is missing");
}

if (!migration.includes("auth.role() <> 'service_role'")) {
  throw new Error("profile role trigger must allow only service role updates");
}

console.log("profile role security checks passed");
