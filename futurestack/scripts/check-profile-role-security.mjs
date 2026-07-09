import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

const checks = [
  {
    file: "app/account/page.tsx",
    forbidden: [
      /auth\.updateUser\(\{\s*data:\s*\{[^}]*\brole\s*:/s,
      /from\(["']profiles["']\)\.upsert\(\{[^}]*\brole\s*:/s,
    ],
  },
  {
    file: "app/signup/page.tsx",
    forbidden: [/options:\s*\{\s*data:\s*\{[^}]*\brole\s*:/s],
  },
  {
    file: "app/api/user/preferences/route.ts",
    forbidden: [/from\(["']profiles["']\)[\s\S]*?\.update\(\{[^}]*\brole\s*:/s],
  },
  {
    file: "lib/clerk/sync-profile.ts",
    forbidden: [
      /\brole\?:/,
      /\{\s*role\s*\}/,
      /\.\.\.\(role\s*\?/,
      /\brole\s*\?\?\s*["']user["']/,
    ],
  },
  {
    file: "supabase/schema.sql",
    forbidden: [/raw_user_meta_data->>'role'/i, /CREATE POLICY\s+"profiles_public_read"/i],
  },
  {
    file: "supabase/deploy_schema.sql",
    forbidden: [/raw_user_meta_data->>'role'/i, /CREATE POLICY\s+"profiles_public_read"/i],
  },
  {
    file: "supabase/complete_schema.sql",
    forbidden: [/raw_user_meta_data->>'role'/i, /CREATE POLICY\s+"profiles_public_read"/i],
  },
  {
    file: "supabase/complete_migration.sql",
    forbidden: [/raw_user_meta_data->>'role'/i, /CREATE POLICY\s+"profiles_public_read"/i],
  },
  {
    file: "supabase/complete_setup.sql",
    forbidden: [/raw_user_meta_data->>'role'/i, /CREATE POLICY\s+"profiles_public_read"/i],
  },
  {
    file: "supabase/migration_005_profile_role_protection.sql",
    required: [
      /persona_role/i,
      /prevent_profile_role_change/i,
      /profiles_role_authorization_check/i,
      /profiles_owner_select/i,
    ],
    forbidden: [/raw_user_meta_data->>'role'/i, /CREATE POLICY\s+"profiles_public_read"/i],
  },
];

const failures = [];

for (const check of checks) {
  const content = readFileSync(join(root, check.file), "utf8");

  for (const pattern of check.forbidden ?? []) {
    if (pattern.test(content)) {
      failures.push(`${check.file} matched forbidden pattern ${pattern}`);
    }
  }

  for (const pattern of check.required ?? []) {
    if (!pattern.test(content)) {
      failures.push(`${check.file} is missing required pattern ${pattern}`);
    }
  }
}

if (failures.length > 0) {
  console.error("Profile role security check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Profile role security check passed.");
