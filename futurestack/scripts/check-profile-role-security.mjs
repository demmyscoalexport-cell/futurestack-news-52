#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync } from "fs";
import { join, resolve } from "path";

const root = process.cwd();
const problems = [];

function read(path) {
  return readFileSync(resolve(root, path), "utf8");
}

function assertAbsent(path, pattern, message) {
  const content = read(path);
  if (pattern.test(content)) {
    problems.push(`${path}: ${message}`);
  }
}

function assertPresent(path, pattern, message) {
  const content = read(path);
  if (!pattern.test(content)) {
    problems.push(`${path}: ${message}`);
  }
}

assertAbsent(
  "app/api/user/preferences/route.ts",
  /role\s*:\s*body\.role/,
  "preferences must not write user input to profiles.role",
);
assertPresent(
  "app/api/user/preferences/route.ts",
  /persona_role\s*:\s*normalizePersonaRole\(body\.role\)/,
  "preferences should store user persona in persona_role",
);
assertAbsent(
  "app/account/page.tsx",
  /\brole\s*:\s*selectedRole\b/,
  "account settings must not write selected persona to profiles.role",
);
assertAbsent(
  "app/signup/page.tsx",
  /\brole\s*:\s*data\.role\b/,
  "signup metadata must not seed profiles.role",
);
assertAbsent(
  "lib/clerk/sync-profile.ts",
  /\.\.\.\(role\s*\?|\brole:\s*role\b/,
  "Clerk sync must not accept arbitrary authorization roles",
);
assertAbsent(
  "lib/clerk/sync-profile.ts",
  /\.eq\(["']email["']/,
  "Clerk sync must not claim existing profiles by email",
);
assertPresent(
  "lib/clerk/sync-profile.ts",
  /role:\s*["']user["']/,
  "Clerk sync must create profiles with the non-privileged user role",
);

const supabaseDir = resolve(root, "supabase");
for (const file of readdirSync(supabaseDir)) {
  if (!file.endsWith(".sql")) continue;
  const path = join("supabase", file);
  const content = read(path);

  if (/raw_user_meta_data->>'role'/.test(content)) {
    problems.push(`${path}: signup trigger must not copy user metadata role`);
  }

  if (/CREATE\s+POLICY\s+"profiles_public_read"[\s\S]*?USING\s*\(\s*true\s*\)/i.test(content)) {
    problems.push(`${path}: profiles must not be publicly readable`);
  }
}

const migrationPath = "supabase/migration_005_profile_role_protection.sql";
if (!existsSync(resolve(root, migrationPath))) {
  problems.push(`${migrationPath}: required migration is missing`);
} else {
  assertPresent(
    migrationPath,
    /CREATE\s+TRIGGER\s+protect_profiles_role/i,
    "migration must install the profile role protection trigger",
  );
  assertPresent(
    migrationPath,
    /COALESCE\(auth\.role\(\),\s*''\)\s*<>\s*'service_role'/,
    "trigger must only allow service-role role changes",
  );
}

if (problems.length > 0) {
  console.error("\nProfile role security check failed:\n");
  for (const problem of problems) {
    console.error(`- ${problem}`);
  }
  console.error("");
  process.exit(1);
}

console.log("Profile role security check passed.");
