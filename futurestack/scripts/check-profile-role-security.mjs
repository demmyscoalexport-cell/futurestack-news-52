import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(relativePath) {
  return readFileSync(join(root, relativePath), "utf8");
}

const checks = [
  {
    file: "app/api/user/preferences/route.ts",
    forbidden: ["role: body.role", "role: body?.role"],
    required: ["persona_role: body.role"],
  },
  {
    file: "app/signup/page.tsx",
    forbidden: ["role: data.role"],
    required: ["persona_role: data.role"],
  },
  {
    file: "app/account/page.tsx",
    forbidden: ["role: selectedRole"],
    required: ["persona_role: selectedRole"],
  },
  {
    file: "lib/clerk/sync-profile.ts",
    forbidden: ["role?: string", "...(role ? { role } : {})", "role ??"],
    required: ['role: "user"'],
  },
];

const sqlFiles = [
  "supabase/schema.sql",
  "supabase/deploy_schema.sql",
  "supabase/complete_schema.sql",
  "supabase/complete_migration.sql",
  "supabase/complete_setup.sql",
  "supabase/migration_005_profile_role_protection.sql",
];

for (const file of sqlFiles) {
  checks.push({
    file,
    forbidden: ["raw_user_meta_data->>'role'"],
    required: ["persona_role", "prevent_profile_role_update"],
  });
}

const failures = [];

for (const check of checks) {
  const content = read(check.file);

  for (const forbidden of check.forbidden) {
    if (content.includes(forbidden)) {
      failures.push(`${check.file}: forbidden pattern found: ${forbidden}`);
    }
  }

  for (const required of check.required) {
    if (!content.includes(required)) {
      failures.push(`${check.file}: required pattern missing: ${required}`);
    }
  }
}

if (failures.length > 0) {
  console.error("Profile role security check failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log("Profile role security check passed.");
