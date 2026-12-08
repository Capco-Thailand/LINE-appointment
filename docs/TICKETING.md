# Project ticket workflow

Follow the [shared ticket workflow](../foundation/docs/TICKETING.md) and [ticket template](../foundation/docs/TICKET_TEMPLATE.md). Record this repository's settings before publishing tickets.

| Setting | Project value |
| --- | --- |
| Feature ID and local backlog and ticket paths | The policy uses `docs/tickets/` for tickets and `docs/implementation-plan/` for plans. Confirm the feature ID prefix and naming convention before publishing. |
| GitHub repository, labels, and inactive records | `Capco-Thailand/LINE-appointment`. Confirm project labels and inactive ticket rules before publishing. |
| Ticket/UX pull request | Base branch `main`. Use `Type: ticket/UX` in the PR description and follow the shared review rules. |
| Issue creation and synchronization | The local policy caller is installed. GitHub activation and a passing test PR are pending. Follow the [GitHub setup instructions](../foundation/docs/TICKETING.md#github-setup) before publishing tickets. |
| Implementation preflight | Record the command and branch exceptions if applicable. |
| Implementation checks and plan approval | Record required checks and where reviewers record plan approval. |

## Ticket creation flow

Follow the [shared ticket creation flow](../foundation/docs/TICKETING.md#ticket-creation-flow) with the configured project values. For UI tickets, link the approved UX documents and mockups. Create or reuse the Issue after the handoff merges. When requirements change, preserve the active Issue and refresh its copy from the local ticket.
