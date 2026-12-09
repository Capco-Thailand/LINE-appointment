---
title: Provision and verify approved isolated staging
type: feature
ticket: d01-deploy-isolated-staging
created: '2026-12-09'
status: in-review
baseline_revision: db726ee79979a4dfd19217dbdfd5fef73e5c3abc
route: full
route_source: manual
review: quick
review_source: pinned
lenses_ran: [quick]
risk: high
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - customer-requirement/docs/DEPLOYMENT.md
  - customer-requirement/docs/DECISIONS.md
  - customer-requirement/docs/SECURITY.md
  - customer-requirement/docs/TEST_PLAN.md
---

**Ticket:** docs/tickets/d01-deploy-isolated-staging.md
**Plan approval:** https://github.com/Capco-Thailand/LINE-appointment/issues/10#issuecomment-7541938005

<frozen-after-approval reason="human-owned intent">

## Intent

Deploy the reviewed Worker to an approved HTTPS staging environment using Wrangler, with a dedicated D1 target, LINE test configuration, and credential scopes that cannot access production. Verify AC-048 by checking resolved build and deployed bindings and by rejecting unsafe inputs before external writes.

## Boundaries & Constraints

Use the pinned Wrangler CLI and the reviewed build. Obtain an owner-approved record for the staging Cloudflare account, Worker, D1 database, preview binding, LINE test channel, HTTPS endpoint, and plan or budget before any remote operation that creates resources or writes data. Verify the credential’s access scope using nonsecret metadata. Use a separate staging account if the available credential cannot be restricted away from production. Keep secrets in approved storage.

Use `CLOUDFLARE_ENV=staging` for the Vite build and inspect its resolved, flattened Wrangler config. Deploy with that explicit checked config. Source migrations use the approved staging database and explicit Wrangler configuration and environment. Reject a missing, mismatched, default-local or production target before an external command. Use synthetic staging fixtures only.

## I/O & Edge-Case Matrix

| Scenario | Expected result |
| --- | --- |
| Approved non-production account, Worker, database, preview policy and LINE config | The checked build, named migration, and Worker deployment target only the staging environment. |
| Missing, mismatched, local placeholder or production target | The guard fails before deployment, migration, or staging data writes. |
| Preview or staging isolation checks | Resolved staging and preview bindings and the scoped credential provide no production access. Disable preview when isolated preview cannot be established. |
| Successful approved deployment | Handover records nonsecret identifiers, exact commit and deployed version, migration evidence, and HTTPS smoke checks. |

</frozen-after-approval>

## Readiness

On December 9, 2026, the requester authorized Wrangler CLI to create the Cloudflare resources needed for staging and supplied LINE Login channel `2013080807` and LIFF app `2013080807-9wHLOL4P`.

Use the runbook names `gathering-staging` and `gathering-db-staging`, a staging `workers.dev` HTTPS endpoint, synthetic data, and disabled preview URLs. Keep the demo within the Workers Free plan limits. Record the account, database ID, and HTTPS origin after verifying the staging credential and provisioning the resources. Set the endpoint of the supplied LIFF app to the verified staging HTTPS origin and confirm the `openid` and `profile` scopes. The independent plan approval and F05 dependency are tracked in issue #10.

## Tasks & Acceptance

1. For a local command-selection guard, write a focused test that supplies approved synthetic staging IDs and intentionally wrong or production-shaped IDs. Red is an incorrect allowed invocation or a missing guard. Green calls no remote command for every disallowed target.
2. Configure the named staging environment from approved nonsecret identifiers. Build and dry-run the approved staging worker with Wrangler. Compare account, Worker, D1 and preview settings with the approved record before enabling remote commands.
3. After explicit authorization, run Wrangler migrations against the named staging database and deploy the built Worker using the verified generated staging config. Verify migration status and the deployed bindings. Any mismatch stops subsequent writes.
4. Record deployment and HTTPS smoke results for the shell route, deep link and API contract. Verify that the intended test LINE config is present without logging secrets. Leave D02 real-device results to D02.

## Verification

Run local isolation tests and application checks. Attach red and green guard results, sanitized dry-run and staging binding evidence, migration status and HTTPS smoke results after authorized deployment.

On December 9, 2026, Wrangler created `gathering-db-staging` in account `c286c13e09a5b1f7388c9936e11dd0e8` and reported APAC. A separate inventory query confirmed database ID `0053ba50-ac35-4a1f-83dc-58168707c60c`. All three migrations applied to that database, and a subsequent list found no pending migrations.

The staging guard test failed before implementation. Regression tests cover the allowed commands, mismatched configuration, and environment overrides, including Wrangler's Worker-name override found in review. The checked Vite build included LIFF ID `2013080807-9wHLOL4P`. Wrangler dry-run showed one D1 binding and the intended origin and LINE channel. The first deployed Worker version `f5e58e4a-f7c7-4af0-8434-be937c69cae2` served `https://gathering-staging.gathering-line-c286c13e.workers.dev/` using the A01 application source from `db726ee79979a4dfd19217dbdfd5fef73e5c3abc`. Cloudflare confirmed that version, the single staging D1 binding, the intended origin and channel, and disabled preview URLs.

HTTPS checks passed for the shell, event deep link, health endpoint with private no-store caching, JSON 404, login origin guard and the public LIFF client bundle. The LINE Developers Console endpoint setting and real-device sign-in remain pending.

Deployed artifact SHA-256 hashes for version `f5e58e4a-f7c7-4af0-8434-be937c69cae2`:

- `/` — `eb241085e3e19525c7a19283583e5f2d0f18fc243b27d84eb34d4ce62bf63eb1`
- `/assets/index-CAzDWrNn.js` — `00c5f037cbda9b0763d5cc27b24f412c562e78fec3c1f1c05a7c68ebf191d5af`

Wrangler listed one authenticated account, the approved staging account, with account and user read scopes and Workers, Workers Scripts and D1 write scopes. Cloudflare's inventories for that account contained only `gathering-staging` and `gathering-db-staging`. The guarded commands reject shell overrides and use an explicit environment file to prevent workspace `.env` files from redirecting Wrangler.

### Staging sign-in compatibility fix

An external-browser sign-in report led to a live API check. Staging returned HTTP 500 for a deliberately invalid synthetic token, although LINE's verifier returned HTTP 400 for that token. The pinned Worker runtime test reproduced the cause. With the current compatibility date, `redirect: "error"` throws before the Worker can contact LINE unless `fetch_redirect_error` is explicitly enabled.

The runtime regression test passed after enabling the flag. The staging build retained the existing D1 and LINE bindings, passed the dry run, and deployed as version `67513544-fc53-4713-8fcd-e4e3e52b3968`. After deployment, `/api/health` returned HTTP 200 and the sign-in endpoint returned the expected HTTP 401 `UNAUTHENTICATED` for the same synthetic token. Real browser sign-in with a LINE account still needs confirmation.

[Cloudflare environments](https://developers.cloudflare.com/workers/vite-plugin/reference/cloudflare-environments/) · [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
