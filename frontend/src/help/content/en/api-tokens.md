---
order: 30
---

# API tokens and MCP

Programs that talk to Track Record without the web UI need an **API
token**: the benchmark harness that uploads results, scripts that read
them through the REST API, and AI assistants that connect through
**MCP**, the Model Context Protocol. A token says which client is
calling and what it may do. People using the web UI need no token.

You create and revoke tokens on the **API tokens** page in the side menu.
No token can create or revoke tokens; that is only possible here.

![The API tokens page with Create token and the switch Show revoked: a table of four active tokens, cleanup job (Delete, never used), chart agent (Write), claude-code laptop (Annotate) and nightly harness (Write, last used Dec 3, 2026), each with a Revoke button](images/api-tokens-list.png)

## Scopes

Every token has one **scope**, chosen when it is created. Give each
client the smallest scope that does its job.

| Scope | What a client may do | For |
| --- | --- | --- |
| **Read** | Read runs, results, the catalogue, charts and dashboards; run charts. | Scripts and assistants that only look. |
| **Annotate** | Read, and add or remove tags and annotations. | Assistants that write down what they found. |
| **Write** | Read, and upload results with the tags a run is created with. Through MCP also create, change and delete charts and dashboards. | The benchmark harness, and assistants that design charts. |
| **Delete** | Read, and mark runs invalid or valid again, and delete runs with all their results. | Cleanup jobs. Give it out sparingly. |

Every scope includes **Read**, but the others do not include each other:
a **Write** token cannot add annotations, and only a **Delete** token can
invalidate or delete runs. A client that needs two of them needs two
tokens.

A scope cannot be changed later. To give a client more or less, create a
new token and revoke the old one.

Some things no token can do, whatever its scope: create or revoke
tokens, set [aliases](aliases.md), and change, rename or delete metrics and derived
metrics. They are only possible in the web UI.

## Create a token

1. Open **API tokens** and click **Create token**.
2. Enter a **Name** that says what the token is for, for example the
   client or the machine that uses it: `nightly harness`,
   `claude-code laptop`. The list shows only the name, so if an active
   token already has it, the dialog warns you.
3. Choose a **Scope**. The dialog starts with **Read**, the least a token
   can do.
4. Click **Create**.

![The Create API token dialog: the name report agent, and the four scopes Read, Annotate, Write (chosen) and Delete with what each may do](images/api-tokens-create.png)

### Copy the secret

The next dialog shows the token itself, a long text that starts with
`trk_`. **Copy it now**: Track Record keeps only a fingerprint of it
(a hash), so it can never show the token again. Click **Copy token**, or
click into the field, which selects it, and copy it with the keyboard.

Below the token, the dialog shows how clients send it. The **?** next to
it opens [Connect a client](#connect-a-client) in a new tab, so the token
stays on screen.

The dialog closes only with **Done**, so you cannot lose the token by a
stray click. If you close it without copying, revoke the token and create
a new one.

![The dialog Token report agent created: a warning to copy the token now, the token trk_… with Copy token, and how clients send it: Authorization: Bearer <token>](images/api-tokens-created.png)

Keep the token like a password: in your client's secret store or an
environment variable, not in a file that others read or in a repository.
Anyone who has it can do what its scope allows.

## The list of tokens

The table lists the active tokens, newest first:

- **Name** and **Scope**. Point at the scope to see what it allows.
- **Created** and **Last used**: when a client last sent a request with
  the token, or **Never**. A token that has not been used for a long time
  is probably no longer needed.
- **Status**: **Active**, or **Revoked** with the time it was revoked.

Revoked tokens are hidden; the count below the table says how many.
Turn on **Show revoked** to list them too. The switch is kept in the
address, so a link to the page shows the same list.

## Revoke a token

Revoke a token when a client no longer needs it, or when it may have
leaked.

1. Click **Revoke** (the crossed-out circle) at the end of its row.
2. The dialog says when the token was last used. Click **Revoke**.

From then on, every request with the token is rejected. A revoked token
cannot be made valid again; a client that still needs access gets a new
token. Revoked tokens stay in the list, under **Show revoked**, so you
can still see which tokens existed.

## Connect a client

Clients send the token with every request, in the `Authorization`
header:

```http
Authorization: Bearer trk_...
```

A request without a token, or with an unknown or revoked one, is
rejected as unauthorized. A request that the token's scope does not
allow is rejected as forbidden. The REST API documents the details in
[Authentication](../../../../../docs/rest/conventions.md#authentication) and
[Token scopes](../../../../../docs/rest/conventions.md#token-scopes).

Machine clients do not use the address of the web UI. They use the
**machine address** of your installation, which whoever runs Track
Record sets up apart from the web UI. Ask them for it. On the local
stack for development, it is `http://localhost:8089`.

- **REST API**: `<machine address>/api/v1/...`. The harness uploads
  results here with a **Write** token, as [Ingestion](../../../../../docs/rest/ingestion.md)
  describes; the [REST API](../../../../../docs/rest/README.md) lists every endpoint with the
  scope it needs.
- **MCP**: `<machine address>/mcp`.

## Connect an AI assistant through MCP

MCP lets an AI assistant, such as Claude Code, use Track Record as a
set of tools: it can list runs, read results, run charts and, with the
right scope, annotate runs or save charts. The assistant decides which
tools to call to answer your question.

The MCP server uses HTTP ("streamable HTTP"): the client needs the
address `<machine address>/mcp` and the token as a header.

### Claude Code

Create a token, then add the server once:

```bash
claude mcp add --transport http track-record https://bench-api.example.com/mcp --header "Authorization: Bearer trk_..."
```

Replace the address with your machine address, and `trk_...` with the
token. Then ask Claude Code something like *"Which runs of
streaming-nightly failed this week?"*.

To share the server with a project without sharing the token, put it in
the project's `.mcp.json` and read the token from an environment
variable, which every user sets to their own token:

```json
{
  "mcpServers": {
    "track-record": {
      "type": "http",
      "url": "https://bench-api.example.com/mcp",
      "headers": { "Authorization": "Bearer ${TR_TOKEN}" }
    }
  }
}
```

### Other clients

Any MCP client that speaks streamable HTTP and can send a header works.
Give it the address `<machine address>/mcp` and the header
`Authorization: Bearer <token>`. Clients that can only start a local
program (stdio) need a bridge that forwards to an HTTP server.

If the client cannot connect although the token is right, the
installation may accept MCP only under its official machine address.
Use exactly the address you were given.

### What an assistant can do

The client sees only the tools its token's scope allows:

| Scope | Tools |
| --- | --- |
| Every scope | List and read runs, case executions, suites, scenarios, test cases, metrics, client devices, derived metrics and annotations; check and evaluate derived metric expressions; list, read, check and run charts (also the built-in **Trends**, **Compare** and **Series**); list and read dashboards; read the reference of the chart format. |
| **Annotate** | Add and remove tags of runs and test cases; create, change and delete annotations. |
| **Write** | Create, change, delete and restore charts and dashboards, and list their revisions. |
| **Delete** | Mark runs invalid or valid again; delete a run. |

Tool parameters and results are those of the REST API: a tool reads
and returns what the matching endpoint in the [REST API](../../../../../docs/rest/README.md)
does. An assistant that writes chart specs reads their format with a tool
of its own; it is the [chart spec](../../../../../docs/rest/chart-spec.md).

MCP never uploads results; the harness does that through the REST API.
A chart or dashboard that an assistant saves is saved as a new revision,
as a save in the web UI is, so you find it in its history and can
restore an earlier one.

Deleting a run cannot be undone. Even with a **Delete** token, the
assistant has to repeat the run's ID to confirm, as in
[Invalidating and deleting runs](../../../../../docs/rest/lifecycle.md). Give such a token only
to an assistant you trust with that, and prefer **Read** or **Annotate**
for everyday questions.

## Next steps

- The [REST API](../../../../../docs/rest/README.md) for scripts and the benchmark harness:
  start with its [Conventions](../../../../../docs/rest/conventions.md) and
  [Ingestion](../../../../../docs/rest/ingestion.md).
- [Dashboards](dashboards.md) and [charts](charts/index.md) that an
  assistant with a **Write** token saved appear in the web UI with the
  others.
- The [glossary](glossary.md) explains the terms that the tools use,
  such as [metric](glossary.md#metric) and [sample](glossary.md#sample).
