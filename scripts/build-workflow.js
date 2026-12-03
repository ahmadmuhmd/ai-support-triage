#!/usr/bin/env node
// Assembles workflow/ai-support-triage.json from the sources in src/.
// Run: npm run build
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').trim();
const id = (n) => `5e7a1c00-0000-4000-8000-${String(n).padStart(12, '0')}`;

const code = (n, name, file, position, notes) => ({
  parameters: { jsCode: read(file) }, id: id(n), name, type: 'n8n-nodes-base.code', typeVersion: 2, position, ...(notes ? { notes } : {}),
});
const ifNode = (n, name, expr, position) => ({
  parameters: {
    conditions: {
      options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
      conditions: [{ id: `${id(n)}-c`, leftValue: `={{ ${expr} }}`, rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
      combinator: 'and',
    },
    looseTypeValidation: true,
    options: {},
  },
  id: id(n), name, type: 'n8n-nodes-base.if', typeVersion: 2.2, position,
});
const slackPost = (n, name, urlExpr, bodyExpr, position) => ({
  parameters: { method: 'POST', url: `={{ ${urlExpr} }}`, sendBody: true, specifyBody: 'json', jsonBody: `={{ JSON.stringify(${bodyExpr}) }}`, options: {} },
  id: id(n), name, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position, onError: 'continueRegularOutput',
});
const sticky = (n, content, position, width, height, color) => ({
  parameters: { content, width, height, color }, id: id(900 + n), name: `Sticky Note ${n}`, type: 'n8n-nodes-base.stickyNote', typeVersion: 1, position,
});

const nodes = [
  sticky(1, '## 🎫 AI Support Triage\nEvery new ticket is classified, prioritised, routed to the right team with an SLA and a draft reply, in about 2 seconds.\n\n**Setup**\n1. Add an **OpenAI** credential on **AI Classify**.\n2. Edit **Config**: product description, Slack webhooks, VIPs.\n3. Click **Test workflow** (runs 4 sample tickets).\n4. **Activate**, then send tickets to the **production URL** of the Webhook node.', [-80, -40], 520, 320, 5),
  sticky(2, '### Understand\nNormalises Zendesk / Freshdesk / Intercom / email / form payloads, strips quoted replies, redacts card numbers and secrets, applies hard rules.', [660, 140], 620, 380, 7),
  sticky(3, '### Decide\nThe AI returns strict JSON. Hard rules (VIP, keywords, security) can only raise priority. If the AI fails, keyword rules take over, so no ticket is dropped.', [1320, 140], 520, 380, 7),
  sticky(4, '### Act\nSlack alert to the owning team, P1 escalation, webhook response. Optional: auto-reply email and Zendesk update (enable the greyed-out nodes).', [1880, 140], 700, 620, 4),

  { parameters: { httpMethod: 'POST', path: 'support-triage', responseMode: 'responseNode', options: {} },
    id: id(1), name: 'New Ticket (Webhook)', type: 'n8n-nodes-base.webhook', typeVersion: 2, position: [0, 300], webhookId: '5e7a1c00-1111-4000-8000-000000000001' },
  { parameters: {}, id: id(2), name: 'Run Manually', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [0, 500] },
  code(3, 'Sample Tickets', 'src/sample-tickets.js', [220, 500]),
  code(4, 'Config', 'src/config.js', [460, 400], 'Edit categories, teams, Slack webhooks, SLA and rules here.'),
  code(5, 'Prepare Ticket', 'src/prepare-ticket.js', [720, 400]),
  {
    parameters: {
      method: 'POST',
      url: '={{ $json.config.ai.baseUrl }}/chat/completions',
      authentication: 'predefinedCredentialType',
      nodeCredentialType: 'openAiApi',
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify($json.aiRequest) }}',
      options: { timeout: 90000, batching: { batch: { batchSize: 5, batchInterval: 500 } } },
    },
    id: id(6), name: 'AI Classify', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: [980, 400],
    retryOnFail: true, maxTries: 3, waitBetweenTries: 3000, onError: 'continueRegularOutput',
    notes: 'Any OpenAI-compatible API. Retries 3x; on failure keyword rules take over.',
  },
  code(7, 'Route & Enrich', 'src/route-and-enrich.js', [1460, 400]),

  { parameters: { respondWith: 'json', responseBody: '={{ JSON.stringify($input.all().length > 1 ? $input.all().map(i => i.json.response) : $json.response) }}', options: {} },
    id: id(8), name: 'Respond to Webhook', type: 'n8n-nodes-base.respondToWebhook', typeVersion: 1.1, position: [1940, 220], onError: 'continueRegularOutput' },
  ifNode(9, 'Should Alert?', '$json.notify', [1940, 400]),
  slackPost(10, 'Team Slack Alert', '$json.slackUrl', '$json.slack', [2200, 380]),
  ifNode(11, 'Is P1?', '$json.escalate', [1940, 560]),
  slackPost(12, 'P1 Escalation', '$json.escalationUrl', '$json.escalationSlack', [2200, 540]),
  ifNode(13, 'Safe to Auto-Reply?', '$json.autoReply', [1940, 720]),
  {
    parameters: {
      fromEmail: 'support@example.com', toEmail: '={{ $json.reply.to }}', subject: '={{ $json.reply.subject }}',
      emailFormat: 'text', text: '={{ $json.reply.text }}', options: { appendAttribution: false },
    },
    id: id(14), name: 'Send Auto-Reply', type: 'n8n-nodes-base.emailSend', typeVersion: 2.1, position: [2200, 700], disabled: true,
  },
  {
    parameters: {
      method: 'PUT',
      url: '=https://YOUR_SUBDOMAIN.zendesk.com/api/v2/tickets/{{ $json.ticketId }}.json',
      authentication: 'predefinedCredentialType',
      nodeCredentialType: 'zendeskApi',
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify({ ticket: { priority: $json.helpdesk.priority, additional_tags: $json.helpdesk.tags, comment: { public: false, body: `AI triage: ${$json.priority} · ${$json.category} → ${$json.team || "none"}\\n${$json.summary}\\n\\nSuggested reply:\\n${$json.suggestedReply}` } } }) }}',
      options: {},
    },
    id: id(15), name: 'Update Zendesk Ticket', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: [1940, 880], disabled: true, onError: 'continueRegularOutput',
    notes: 'Optional: writes priority, tags and an internal note back to Zendesk.',
  },
];

const link = (to) => ({ node: to, type: 'main', index: 0 });
const connections = {
  'New Ticket (Webhook)': { main: [[link('Config')]] },
  'Run Manually': { main: [[link('Sample Tickets')]] },
  'Sample Tickets': { main: [[link('Config')]] },
  Config: { main: [[link('Prepare Ticket')]] },
  'Prepare Ticket': { main: [[link('AI Classify')]] },
  'AI Classify': { main: [[link('Route & Enrich')]] },
  'Route & Enrich': { main: [[link('Respond to Webhook'), link('Should Alert?'), link('Is P1?'), link('Safe to Auto-Reply?'), link('Update Zendesk Ticket')]] },
  'Should Alert?': { main: [[link('Team Slack Alert')], []] },
  'Is P1?': { main: [[link('P1 Escalation')], []] },
  'Safe to Auto-Reply?': { main: [[link('Send Auto-Reply')], []] },
};

const workflow = {
  name: 'AI Support Triage',
  nodes,
  connections,
  pinData: {},
  settings: { executionOrder: 'v1', saveManualExecutions: true },
  meta: { templateCredsSetupCompleted: false },
  tags: [],
};

const outFile = path.join(root, 'workflow', 'ai-support-triage.json');
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(workflow, null, 2) + '\n');
console.log(`Wrote ${path.relative(root, outFile)} (${nodes.length} nodes)`);
