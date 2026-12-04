import { execFileSync } from 'node:child_process';
import * as path from 'node:path';
import { UserRole } from '../../src/app/api/types.gen';
import type { User } from '../../src/app/api/types.gen';

/*
 * Shared E2E environment. Imported by playwright.config.ts, the global setup and the
 * fixtures so there is exactly one definition of "where does the E2E stack live".
 *
 * The E2E stack deliberately runs on its own ports, separate from the dev stack
 * (4200 / 5600). That way an E2E run can never attach to a dev server that is pointed
 * at the dev database, and you can keep the dev stack (or the Aspire AppHost) running
 * while tests execute.
 */

export const FRONTEND_URL = process.env['E2E_BASE_URL'] ?? 'http://localhost:4201';
export const API_URL = process.env['E2E_API_URL'] ?? 'http://localhost:5601';

/*
 * The E2E database is dropped and recreated on every run (see reset-database.mjs); the API
 * rebuilds it via Database.Migrate() + EnsureSeedData() as it boots. Never point this at a
 * database you care about — reset-database.mjs refuses names without "E2E" in them for exactly
 * that reason.
 */
export const E2E_DB_CONNECTION = process.env['E2E_DB_CONNECTION']
  ?? `Server=${resolveLocalSqlServer()};Database=WorkoutTrackerE2E;Trusted_Connection=True;TrustServerCertificate=true`;

/*
 * Finds the local SQL Server to use when E2E_DB_CONNECTION isn't set. Dev machines differ: some run the default
 * instance (".") and some run SQL Express (".\SQLEXPRESS"). Each candidate is probed with sqlcmd (which E2E needs anyway,
 * see reset-database.mjs) and the first one that answers wins. The result is cached in the environment so the config and
 * every worker process probe only once. If nothing answers, ".\SQLEXPRESS" is returned so the failure message from the
 * database reset names a concrete server; set E2E_DB_CONNECTION to point elsewhere.
 */
function resolveLocalSqlServer(): string {
  const cached = process.env['E2E_RESOLVED_SQL_SERVER'];
  if (cached) return cached;

  const candidates = ['.', '.\\SQLEXPRESS'];
  const resolved = candidates.find(server => {
    try {
      //-l 3: give up on the login after 3 seconds, so a missing instance doesn't stall startup.
      execFileSync('sqlcmd', ['-S', server, '-E', '-l', '3', '-b', '-Q', 'SELECT 1'], { stdio: 'ignore', timeout: 10_000 });
      return true;
    } catch {
      return false;
    }
  }) ?? candidates[candidates.length - 1];

  process.env['E2E_RESOLVED_SQL_SERVER'] = resolved;
  return resolved;
}

export const AUTH_DIR = path.join(__dirname, '..', '.auth');
export const PROVISIONED_USERS_FILE = path.join(AUTH_DIR, 'users.json');

/** What the global setup records about each account it created: enough to identify it, nothing sensitive. */
export type ProvisionedUser = Pick<User, 'id' | 'publicId' | 'name' | 'role'>;

/*
 * How many requests the three anonymous password-reset endpoints allow per client IP in a window. The API's default is
 * 10; the E2E stack raises it so the ordinary reset tests have room, and so the one test that deliberately exceeds it knows
 * how many requests that takes (see password-reset.e2e.ts and Program.cs).
 */
export const E2E_PASSWORD_RESET_PERMIT_LIMIT = 25;

/*
 * The one-time setup code the API requires to create the first administrator. Normally it is generated
 * at random and printed on the API's console; the E2E stack pins it (via Setup__Code, see
 * playwright.config.ts) so the global setup can use it. It protects nothing: it only works against the
 * disposable E2E database, on a localhost port, until the global setup consumes it.
 */
export const E2E_SETUP_CODE = process.env['E2E_SETUP_CODE'] ?? 'e2e-setup-code-0000-not-a-secret';

/*
 * Accounts the global setup provisions into the freshly reset database.
 *
 * Order matters: the admin is created first, through the one-time setup endpoint (POST /api/Setup/first-admin),
 * because creating any other user requires an administrator. The standard user is then created by that admin.
 * The global setup asserts the roles that come back rather than trusting them silently.
 *
 * The API runs with SimpleLogin=true, which skips password verification altogether, so these
 * passwords are only meaningful if that setting is ever turned off for an E2E run.
 */
export const E2E_ADMIN = {
  userName: 'e2e-admin',
  emailAddress: 'e2e-admin@workouttracker.test',
  password: 'E2eAdminPassw0rd!',
  role: UserRole.ADMINISTRATOR,
};

export const E2E_USER = {
  userName: 'e2e-user',
  emailAddress: 'e2e-user@workouttracker.test',
  password: 'E2eUserPassw0rd!',
  role: UserRole.STANDARD,
};

/* localStorage keys the Angular AuthService reads on startup. */
export const TOKEN_STORAGE_KEY = 'WorkoutTrackerToken';
export const REFRESH_TOKEN_STORAGE_KEY = 'WorkoutTrackerRefreshToken';
