---
name: create-issue
description: Always follow this workflow when creating GitHub issues — includes setting project fields
---

# Issue Creation Workflow

When creating a GitHub issue, ALWAYS complete both steps:

## Step 1: Create the issue

Use `mcp__github__issue_write` with method `create`.

## Step 2: Add to project and set fields

After creating the issue, add it to the project and set Area, Priority, Type and Status (see "Field assignment" below).

**Project ID:** `PVT_kwHOAMvZLs4BUlKK`

**Field IDs:**
- Area: `PVTSSF_lAHOAMvZLs4BUlKKzhBsYJc`
- Priority: `PVTSSF_lAHOAMvZLs4BUlKKzhBsYHc`
- Type: `PVTSSF_lAHOAMvZLs4BUlKKzhBsYLI`
- Status: `PVTSSF_lAHOAMvZLs4BUlKKzhBsWgQ`

**Area options:**
- Playback: `cfb4ad6f`
- Organize: `5f5f7c23`
- Discover: `4db772e6`
- Insights: `ce53ba12`
- Platform: `8fe1ea22`

**Priority options:**
- Blocker: `3b4ee253`
- Critical: `d24dc287`
- Major: `2bd3994b`
- Normal: `ac94c393`
- Minor: `09a9c4e5`

**Type options:**
- Story: `7e1dd90c`
- Bug: `1e9dc82c`
- Task: `3e9e8372`

**Status options:**
- Backlog: `f75ad846`
- Ready: `61e4505c`
- In progress: `47fc9ee4`
- In review: `df73e18b`
- Done: `98236657`

## How to add issue to project and set fields

First, add the issue to the project to get the item ID:

```graphql
mutation {
  addProjectV2ItemById(input: {
    projectId: "PVT_kwHOAMvZLs4BUlKK"
    contentId: "<ISSUE_NODE_ID>"
  }) {
    item { id }
  }
}
```

Get the issue node ID via: `gh api repos/toofanian/bummer/issues/<NUMBER> --jq .node_id`

Then set each field:

```graphql
mutation {
  updateProjectV2ItemFieldValue(input: {
    projectId: "PVT_kwHOAMvZLs4BUlKK"
    itemId: "<ITEM_ID>"
    fieldId: "<FIELD_ID>"
    value: { singleSelectOptionId: "<OPTION_ID>" }
  }) {
    projectV2Item { id }
  }
}
```

Run via: `gh api graphql -f query='<MUTATION>'` with `dangerouslyDisableSandbox: true`

## Field assignment

Assign Area/Priority/Type based on context — don't ask, just set them. Use your best judgment. User trusts your defaults.
