import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(relativePath) {
  return readFileSync(join(root, relativePath), "utf8");
}

const checks = [
  {
    file: "app/api/user/preferences/route.ts",
    forbidden: [
      { label: "role: body.role", pattern: /(^|[^A-Za-z0-9_])role:\s*body\.role/ },
      { label: "role: body?.role", pattern: /(^|[^A-Za-z0-9_])role:\s*body\?\.role/ },
    ],
    required: ["persona_role: body.role"],
  },
  {
    file: "app/signup/page.tsx",
    forbidden: [
      { label: "role: data.role", pattern: /(^|[^A-Za-z0-9_])role:\s*data\.role/ },
    ],
    required: ["persona_role: data.role"],
  },
  {
    file: "app/account/page.tsx",
    forbidden: [
      { label: "role: selectedRole", pattern: /(^|[^A-Za-z0-9_])role:\s*selectedRole/ },
    ],
    required: ["persona_role: selectedRole"],
  },
  {
    file: "lib/clerk/sync-profile.ts",
    forbidden: [
      { label: "role?: string", pattern: /role\?:\s*string/ },
      { label: "...(role ? { role } : {})", pattern: /\.\.\.\(role \? \{ role \} : \{\}\)/ },
      { label: "role ??", pattern: /role\s*\?\?/ },
    ],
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
    forbidden: [
      { label: "raw_user_meta_data->>'role'", pattern: /raw_user_meta_data->>'role'/ },
    ],
    required: ["persona_role", "prevent_profile_role_update"],
  });
}

const failures = [];

for (const check of checks) {
  const content = read(check.file);

  for (const forbidden of check.forbidden) {
    if (forbidden.pattern.test(content)) {
      failures.push(`${check.file}: forbidden pattern found: ${forbidden.label}`);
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
