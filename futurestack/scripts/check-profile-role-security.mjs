import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(relativePath) {
  return readFileSync(join(root, relativePath), "utf8");
}

const checks = [
  {
    file: "app/api/user/preferences/route.ts",
    description: "preferences API must not write profiles.role",
    validate: (source) =>
      !/role\s*:\s*body\.role/.test(source) &&
      !/\.update\(\s*\{[\s\S]*?\brole\s*:/.test(source),
  },
  {
    file: "app/account/page.tsx",
    description: "account profile upsert must not write profiles.role",
    validate: (source) =>
      !/from\("profiles"\)\.upsert\(\s*\{[\s\S]*?\brole\s*:/.test(source),
  },
  {
    file: "lib/clerk/sync-profile.ts",
    description: "Clerk sync must not accept role or claim profiles by email",
    validate: (source) =>
      !/\brole\??\s*:\s*string/.test(source) &&
      !/\brole\s*\?\?/.test(source) &&
      !/\.\.\.\(\s*role/.test(source) &&
      !/\.eq\("email",\s*email\)/.test(source) &&
      /role:\s*"user"/.test(source),
  },
  {
    file: "supabase/migration_005_profile_role_protection.sql",
    description: "migration must protect role writes and private profile reads",
    validate: (source) =>
      /prevent_profile_role_update/.test(source) &&
      /auth\.role\(\)\s*<>\s*'service_role'/.test(source) &&
      /CREATE POLICY "profiles_owner_read"/.test(source) &&
      /DROP POLICY IF EXISTS "profiles_public_read"/.test(source) &&
      !/raw_user_meta_data->>'role'/.test(source),
  },
];

const failures = checks.filter(({ file, validate }) => !validate(read(file)));

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`FAIL ${failure.file}: ${failure.description}`);
  }
  process.exit(1);
}

console.log("Profile role security checks passed.");
