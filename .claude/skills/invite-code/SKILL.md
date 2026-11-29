---
name: invite-code
description: Get an unused invite code from Supabase
user_invocable: true
---

# Get Unused Invite Code

Use the Supabase MCP to query for an unredeemed invite code.

**Project ID:** `qahbkhrpqeslmtiovgrb`

**Query:**
```sql
SELECT code FROM invite_codes WHERE redeemed_at IS NULL LIMIT 1;
```

Run this via `mcp__supabase__execute_sql` with the project ID and query above. Return the code to the user.
