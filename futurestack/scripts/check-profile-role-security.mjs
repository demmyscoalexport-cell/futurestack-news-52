import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(relativePath) {
  return readFileSync(join(root, relativePath), "utf8");
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

const preferencesRoute = read("app/api/user/preferences/route.ts");
assert(
  preferencesRoute.includes("persona_role: body.role"),
  "preferences route must store onboarding persona in profiles.persona_role",
);
assert(
  !/(^|[^A-Za-z0-9_])role:\s*body\.role/.test(preferencesRoute),
  "preferences route must not write request role into profiles.role",
);

const accountPage = read("app/account/page.tsx");
assert(
  accountPage.includes("persona_role: selectedRole"),
  "account page must store selected persona in persona_role",
);
assert(
  !/data:\s*\{[^}]*\brole:\s*selectedRole/s.test(accountPage),
  "account page must not write selectedRole to auth metadata role",
);
assert(
  !/\brole:\s*selectedRole/.test(accountPage),
  "account page must not write selectedRole to profiles.role",
);

const signupPage = read("app/signup/page.tsx");
assert(
  signupPage.includes("persona_role: data.role"),
  "signup page must store selected persona in metadata persona_role",
);
assert(
  !/data:\s*\{[^}]*\brole:\s*data\.role/s.test(signupPage),
  "signup page must not send selected persona as auth metadata role",
);

const clerkSync = read("lib/clerk/sync-profile.ts");
assert(
  !/\brole\?:/.test(clerkSync) && !/\(\s*role\s*\?/.test(clerkSync),
  "Clerk profile sync payload must not accept or spread caller-supplied role",
);
assert(
  /role:\s*"user"/.test(clerkSync),
  "new Clerk-linked profiles must default authorization role to user",
);

const sqlFiles = [
  "supabase/schema.sql",
  "supabase/deploy_schema.sql",
  "supabase/complete_schema.sql",
  "supabase/complete_migration.sql",
  "supabase/complete_setup.sql",
  "supabase/migration_005_profile_role_protection.sql",
];

for (const sqlFile of sqlFiles) {
  const sql = read(sqlFile);
  assert(
    !/raw_user_meta_data->>'role'/i.test(sql),
    `${sqlFile} must not copy signup metadata role into profiles.role`,
  );
  assert(
    !/CREATE\s+POLICY\s+"profiles_public_read"/i.test(sql),
    `${sqlFile} must not create public profile read policy`,
  );
}

const roleProtection = read("supabase/migration_005_profile_role_protection.sql");
assert(
  roleProtection.includes("protect_profile_role") &&
    roleProtection.includes("auth.role() <> 'service_role'"),
  "profile role protection migration must guard non-service role changes",
);
assert(
  roleProtection.includes('CREATE POLICY "profiles_owner_read"'),
  "profile role protection migration must replace public profile reads with owner reads",
);

console.log("profile role security checks passed");
