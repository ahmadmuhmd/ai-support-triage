# How triage decides

Each ticket goes through four stages, in this order. Each stage can only make the ticket **more** cautious or urgent.

## 1. Prepare (no AI)

- **Normalise:** fields are read from many payload shapes (`subject` / `title` / `ticket.subject` / `freshdesk_webhook.ticket_subject` / `data.item.source.subject`, and the same for body, email, name, ID and URL). A body like `{ "tickets": [...] }` or a plain array is split into separate tickets.
- **Clean:** HTML becomes text. Everything after `On … wrote:`, `-----Original Message-----`, a second `From:` header, a `--` signature line or `Sent from my iPhone` is removed. Lines starting with `>` are removed.
- **Redact** (`redactSensitiveData`):

| Pattern | Replaced with |
|---|---|
| 13–19 digit numbers passing the Luhn check | `[CARD ••••1234]` |
| IBAN-shaped strings | `[IBAN]` |
| `123-45-6789` | `[ID NUMBER]` |
| `sk_live_…`, `sk-…`, `AKIA…`, `ghp_…` | `[SECRET]` |
| `password: …` | `password: [REDACTED]` |

- **Trim** to `ai.maxInputChars`, keeping the first 70% and the last 30%.
- **Hard signals:** a `priorityFloors` phrase match, VIP status from email or domain, and a de-duplication key built from the sender and the subject without `RE:`/`FW:`.

## 2. AI classification

One Chat Completions call with `response_format: json_schema` and `strict: true`. The categories come from **Config**, so the model can only answer with categories you defined. The system prompt:

- defines each category and each priority level by business impact
- tells the model that ticket text is untrusted, and to flag any attempt to instruct it (`injection_suspected`)
- tells the reply draft never to promise refunds, credits, fixes or timelines, and never to ask for credentials

The node retries 3 times, 3 seconds apart. It sends 5 tickets per batch with a 0.5 s gap, which helps with rate limits.

## 3. Rules on top of the AI

| Rule | Effect |
|---|---|
| Output validation | Unknown category → `other` · invalid priority → `P3` · confidence limited to 0–1 |
| `priorityFloors` match | Priority raised to the floor (P1 or P2) |
| VIP | Raised one level (P4→P3→P2). Never automatically to P1. |
| `security` category | At least P2 |
| `spam` | P4, no team, no alert |
| Empty ticket | P4, `other` |
| AI failed | Keyword rules choose the category. Outage and security → P2, everything else → P3. Confidence is 0.3 and the ticket is flagged for review. |

**Needs review** is set when the AI asks for a human, confidence is below `minConfidence`, injection is suspected, or the AI failed.

## 4. Actions

| Action | When |
|---|---|
| Team Slack alert | Not spam, priority in `alertPriorities`, a webhook URL exists, and either not a duplicate or P1 |
| P1 escalation | P1, `escalationSlackWebhookUrl` set, not a duplicate |
| Auto-reply | `autoReply.enabled`, an allowed category, confidence ≥ `autoReply.minConfidence`, no review needed, no churn risk, not very negative, P3 or P4, not a duplicate, and the customer's email is known |
| Webhook response | Always (the full triage result) |

### SLA

`slaDueAt` = received time + `sla[priority]` minutes, counted in calendar time. Slack shows it in each reader's own timezone.

### Duplicates

Duplicates are tracked in n8n workflow static data, which persists between production executions. Entries older than `duplicateWindowHours` are removed on every run. Under very high parallel load, two near-simultaneous duplicates can both alert. That's harmless, but worth knowing.
