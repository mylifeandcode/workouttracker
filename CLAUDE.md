# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

A two-part WorkoutTracker app intended for home use on a private network:

- `API/` — a .NET 10 solution (clean-architecture backend, ASP.NET Core Web API) plus a .NET Aspire AppHost.
- `workout-tracker/` — a standalone, zoneless Angular 22 frontend.

Two companion guides go deeper than this file; read them before working in their area:
- [workout-tracker/CLAUDE.md](workout-tracker/CLAUDE.md) — the authoritative frontend guide (architecture, startup ordering, services, conventions, testing).
- [.github/copilot-instructions.md](.github/copilot-instructions.md) — cross-cutting conventions and guardrails for both backend and frontend.
- [docs/domain-model.md](docs/domain-model.md) — Mermaid class diagram of the domain entities and their EF Core relationships.

This file is the big-picture summary that connects the two halves. `README.md` is just screenshots.

## Commands

### Backend (run from `API/`)
- Build: `dotnet build WorkoutTracker.sln`
- Run API directly: `dotnet run --project WorkoutTracker.API/WorkoutTracker.API.csproj` (listens on `http://localhost:5600`)
- Run all tests: `dotnet test WorkoutTracker.Tests/WorkoutTracker.Tests.csproj`
- Run a single test: `dotnet test WorkoutTracker.Tests/WorkoutTracker.Tests.csproj --filter "FullyQualifiedName~WorkoutServiceTests"` (or `Name~SpecificTestMethod`)

### Aspire orchestration (run from `API/`)
- `dotnet run --project WorkoutTracker.AppHost/WorkoutTracker.AppHost.csproj` brings up the whole system: a SQL Server container, the API, and the Angular dev server (`npm run start`), wired together with service discovery. The `API/.claude/skills/aspire` skill covers driving the AppHost via the Aspire CLI.

### Frontend (run from `workout-tracker/`)
- See [workout-tracker/CLAUDE.md](workout-tracker/CLAUDE.md). In short: `npm install`, `npm run start` (proxies `/api` → `http://localhost:5600`), `npm run test`, `npm run lint`, `npm run build`.
- End-to-end tests: `npm run e2e` (Playwright). It starts its own full stack — API on `:5601` and dev server on `:4201` against a disposable `WorkoutTrackerE2E` database that is dropped and rebuilt every run — so it needs nothing running first and won't collide with the dev stack or the Aspire AppHost. Details in the frontend guide's [E2E tests](workout-tracker/CLAUDE.md#e2e-tests) section.

## Backend architecture

**Clean-architecture layering with a strict dependency direction** (enforced by project references):
- `WorkoutTracker.API` — composition root: controllers (kept thin), `Mappers/` (entity↔DTO), `Auth/`, `Configuration/` (startup config validators such as `CorsOriginValidator`), and all startup wiring in [Program.cs](API/WorkoutTracker.API/Program.cs). References Application + Domain + ServiceDefaults.
- `WorkoutTracker.Application` — use-case services, organized by feature (`Exercises`, `Resistances`, `Security`, `Users`, `Workouts`, `Shared`), each with `Interfaces/`, `Services/`, `Models/`. References Domain + Repository.
- `WorkoutTracker.Domain` — entities and business objects, by feature. No outward dependencies.
- `WorkoutTracker.Repository` — generic `Repository<T>` / `IRepository<T>` abstractions. References Data.
- `WorkoutTracker.Data` — EF Core `WorkoutsContext`, `EntitySetup/` (Fluent API config), `Migrations/`, and seed helpers.
- `WorkoutTracker.ServiceDefaults` — Aspire shared defaults (telemetry, health, service discovery).
- `WorkoutTracker.Tests` — MSTest + Moq + Shouldly, mirroring `Auth/`, `Configuration/`, `Controllers/`, `Mappers/` and `Services/`, with builders under `TestHelpers/`.

Keep business rules in Application services, EF specifics in Repository/Data, and out of controllers. Prefer the existing `*Mapper` classes over ad-hoc DTO mapping.

**Dependency injection is convention-driven via Autofac** ([Program.cs](API/WorkoutTracker.API/Program.cs) `RegisterStuff`). Across all `Workout*` assemblies, types are auto-registered by suffix: `*Service` and `*Repository` → as their implemented interfaces; `*Mapper` → as interfaces, singletons. **When you add a new service/repository/mapper, follow the suffix naming or it won't be registered.** Closed `Repository<T>` registrations and a few parameterized services (`EmailService`, `UserService`) are wired explicitly.

**Startup is load-bearing** ([Program.cs](API/WorkoutTracker.API/Program.cs)): on boot it runs `context.Database.Migrate()` (wrapped in a retry loop that tolerates SQL Server still recovering from its data volume — important under Aspire/Docker) then `EnsureSeedData()`. Treat migration and startup changes carefully.

**Auth** is JWT bearer (issuer/audience/key from `Jwt:*` config). The signing key (`Jwt:Key`) is **never committed**: supply it via user-secrets (local), the `Jwt__Key` env var (Docker/prod), or the AppHost `jwt-key` parameter (Aspire). `Program.cs` refuses to start if it is missing or under 32 bytes. See the README's "Configuring the JWT signing key". **Creating users is administrator-only** (`POST /api/Users/new`); the very first administrator is created through `SetupController` (`/api/Setup`), gated by a one-time setup code that `SetupCodeProvider` prints to the API console while no user exists, or that the operator supplies as `Setup:Code` where the console isn't visible, such as IIS (see the README's "First-run setup"). A configured code is locked out for 15 minutes after 5 wrong guesses; a generated one is replaced. **Password reset** is by one-time token (`PasswordResetService`): only its SHA-256 hash is stored, the emailed link carries it after a `#`, the public request always answers an empty 204, an administrator can create a token for a user when there is no email (`POST /api/Users/{publicId}/password-reset`, in `PasswordResetsController`), and the three anonymous reset endpoints are rate limited per IP (`password-reset` policy). All new passwords go through `PasswordPolicy` (12 characters minimum). See the README's "Password reset". The matching frontend behavior (silent refresh, token replay) is documented in the frontend guide.

## The backend↔frontend contract

The frontend's API client is generated from the backend's OpenAPI document, so the two are coupled through that schema:
- The backend emits OpenAPI 3.1 at `http://localhost:5600/openapi/v1.json`, shaped by custom transformers in [Program.cs](API/WorkoutTracker.API/Program.cs) (`IntIsNoStringSchemaTransformer`, `NonNullableRequiredSchemaTransformer`, `EnumSchemaDocumentTransformer`) that fix integer/number typing, required-ness, and enum var-names.
- The frontend regenerates its typed client (`workout-tracker/src/app/api/**`, treated as generated — never hand-edited) via `npm run gen-api-models` against that document.

If you change a DTO, enum, or nullability on the backend, regenerate the frontend client rather than editing it. If you change the transformers, expect the generated client shape to change.

## Local environment notes
- The API connection string (`WorkoutTrackerDatabase` in `appsettings.json`) is machine-specific when running the API standalone; under the Aspire AppHost the SQL Server connection is injected automatically.
- CORS is closed by default: `SiteCorsPolicy` allows only the origins in `Cors:AllowedOrigins` (empty by default, since the dev server, Aspire and nginx all proxy `/api` same-origin). Origins are validated at startup by `CorsOriginValidator`; see the README's "CORS" section.
- Local HTTPS cert trust may be needed — see [DevCertInfo.txt](DevCertInfo.txt).
- Don't edit generated/artifact folders: `**/bin/**`, `**/obj/**`, `API/**/Logs/**`, `API/WorkoutTracker.Tests/TestResults/**`, and (frontend) `coverage/`, `dist/`, `src/app/api/**`.

## Change quality
- Prefer minimal diffs that preserve existing style and naming; don't refactor unrelated files in the same change.
- When a change spans both halves, build/test each side independently.
- Adjust or add tests when behavior changes.
