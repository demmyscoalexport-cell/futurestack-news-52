#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync } from "fs";
import { join, resolve } from "path";

const root = process.cwd();
const problems = [];

function read(path) {
  return readFileSync(resolve(root, path), "utf8");
}

function assertPresent(path, pattern, message) {
  const content = read(path);
  if (!pattern.test(content)) {
    problems.push(`${path}: ${message}`);
  }
}

function assertAbsent(path, pattern, message) {
  const content = read(path);
  if (pattern.test(content)) {
    problems.push(`${path}: ${message}`);
  }
}

// User-facing preference/account writes must never set billing plan.
assertAbsent(
  "app/api/user/preferences/route.ts",
  /\bplan\s*:/,
  "preferences must not write profiles.plan",
);
assertAbsent(
  "app/account/page.tsx",
  /\bplan\s*:/,
  "account settings must not write profiles.plan",
);
assertAbsent(
  "app/signup/page.tsx",
  /\bplan\s*:/,
  "signup must not seed profiles.plan from client input",
);
assertAbsent(
  "lib/clerk/sync-profile.ts",
  /\bplan\s*:/,
  "Clerk sync must not set profiles.plan",
);

// Paystack/Stripe webhooks may update plan via service role — required.
assertPresent(
  "app/api/paystack/webhook/route.ts",
  /\.update\(\{\s*plan/,
  "Paystack webhook should update plan after verified payment",
);
assertPresent(
  "app/api/paystack/verify/route.ts",
  /\.update\(\{\s*plan/,
  "Paystack verify should update plan after verified payment",
);

const migrationPath = "supabase/migration_006_profile_billing_protection.sql";
if (!existsSync(resolve(root, migrationPath))) {
  problems.push(`${migrationPath}: required migration is missing`);
} else {
  assertPresent(
    migrationPath,
    /CREATE\s+TRIGGER\s+protect_profiles_billing/i,
    "migration must install the profile billing protection trigger",
  );
  assertPresent(
    migrationPath,
    /COALESCE\(auth\.role\(\),\s*''\)\s*<>\s*'service_role'/,
    "trigger must only allow service-role billing field changes",
  );
  assertPresent(
    migrationPath,
    /NEW\.plan\s+IS\s+DISTINCT\s+FROM\s+OLD\.plan/i,
    "trigger must block unauthorized plan changes",
  );
}

const supabaseDir = resolve(root, "supabase");
let schemaMentionsTrigger = false;
for (const file of readdirSync(supabaseDir)) {
  if (!file.endsWith(".sql")) continue;
  const path = join("supabase", file);
  const content = read(path);
  if (/protect_profiles_billing/i.test(content)) {
    schemaMentionsTrigger = true;
  }
  // Fresh schema installs should not leave billing unprotected when they define owner UPDATE.
  if (
    /CREATE\s+POLICY\s+"profiles_owner_(?:write|update)"/i.test(content) &&
    /plan\s+text\s+DEFAULT\s+'free'/i.test(content) &&
    !/prevent_profile_billing_escalation/i.test(content) &&
    file !== "migration_006_profile_billing_protection.sql"
  ) {
    // Only flag the primary schema entry points we maintain for new installs.
    if (
      [
        "schema.sql",
        "deploy_schema.sql",
        "complete_schema.sql",
        "complete_setup.sql",
        "complete_migration.sql",
      ].includes(file)
    ) {
      problems.push(
        `${path}: owner UPDATE policy exists without billing protection trigger`,
      );
    }
  }
}

if (!schemaMentionsTrigger) {
  problems.push(
    "supabase/: at least one schema/migration file must define protect_profiles_billing",
  );
}

if (problems.length > 0) {
  console.error("\nProfile billing security check failed:\n");
  for (const problem of problems) {
    console.error(`- ${problem}`);
  }
  console.error("");
  process.exit(1);
}

console.log("Profile billing security check passed.");
