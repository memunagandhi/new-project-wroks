# Source inventory (today: 2026-12-02)

Claims may only be made from these sources, and a claim's source must be the right type (security claims need a certificate or audit report, customer claims need an approved reference).

| Source | Type | Owner | Last reviewed | Age | Claims it supports |
|---|---|---|---|---|---|
| Product documentation (S-docs) | documentation | Product manager | 2026-10-05 | 58 d | feat-capacity, feat-reports, int-gcal |
| Release notes (S-release) | documentation | Product manager | 2026-09-01 | 92 d | none |
| Pricing page (S-pricing) | pricing | Marketing lead | 2026-05-12 | 204 d | price-start |
| Security policy page (S-security) | policy | Head of engineering | 2026-08-20 | 104 d | none |

## Rules for claim sources
- **product** claims need: documentation
- **integration** claims need: documentation
- **pricing** claims need: pricing
- **security** claims need: certificate or audit-report – **no such source in the inventory yet**
- **customer** claims need: approved-reference – **no such source in the inventory yet**

## Claim register
| Claim | Type | Status | Source | Verified on | Usable |
|---|---|---|---|---|---|
| feat-capacity: Kestrel Planner shows planned workload against team capacity by week. | product | verified | S-docs | 2026-10-05 | yes |
| feat-reports: You can export plans and utilisation reports as CSV files. | product | verified | S-docs | 2026-10-05 | yes |
| int-gcal: Kestrel Planner connects to Google Calendar. | integration | verified | S-docs | 2026-10-05 | yes |
| int-slack: Kestrel Planner connects to Slack for notifications. | integration | needs-check | — | — | no – not verified (needs-check) |
| sec-cert: Kestrel Ops holds an independent security certification. | security | needs-check | — | — | no – not verified (needs-check) |
| sec-sso: Single sign-on is available. | security | needs-check | — | — | no – not verified (needs-check) |
| cust-ref: Operations teams use Kestrel Planner every week. | customer | needs-check | — | — | no – not verified (needs-check) |
| price-start: Pricing starts per user per month. | pricing | needs-check | S-pricing | — | no – not verified (needs-check) |
