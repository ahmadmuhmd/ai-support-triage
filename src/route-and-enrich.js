// ---- Route & Enrich: validate the AI output, apply hard rules, pick a team, SLA, de-dupe, build alerts ----
const prepared = $('Prepare Ticket').all();
const responses = $input.all();
const RANK = { P1: 1, P2: 2, P3: 3, P4: 4 };
const PRIORITY_STYLE = { P1: '🔴', P2: '🟠', P3: '🟡', P4: '⚪' };
const SENTIMENT = { very_negative: '😡', negative: '🙁', neutral: '😐', positive: '🙂' };
const ZENDESK_PRIORITY = { P1: 'urgent', P2: 'high', P3: 'normal', P4: 'low' };
const higher = (a, b) => (RANK[a] <= RANK[b] ? a : b);
const bump = (p) => ({ P4: 'P3', P3: 'P2', P2: 'P2', P1: 'P1' }[p]);
const clamp01 = (n) => Math.max(0, Math.min(1, Number(n) || 0));

// Keyword fallback, used only when the AI call fails.
const FALLBACK = [
  ['outage', /\b(down|outage|502|503|504|not loading|unavailable)\b/],
  ['security', /\b(hack|breach|phish|compromis|suspicious login|vulnerab)/],
  ['legal_compliance', /\b(gdpr|dpa|lawyer|legal|subpoena|compliance)\b/],
  ['refund_cancellation', /\b(refund|cancel|chargeback|money back|downgrade)/],
  ['account_access', /\b(log ?in|password|2fa|sso|locked out|sign ?in)\b/],
  ['how_to', /\b(how (do|can|to)|where (is|can)|is there a way)\b/],
  ['feature_request', /\b(feature request|would be (great|nice)|can you add|please add|wish)\b/],
  ['billing', /\b(charged?|billing|payment|receipt|vat|tax|invoice[sd]?)\b/],
  ['bug', /\b(error|bug|broken|crash|doesn'?t work|not working|fails?)\b/],
  ['spam', /\b(partnership opportunity|10x your|seo services|book a call|unsubscribe)\b/],
];

const state = $getWorkflowStaticData('global');
const now = Date.now();
const out = [];

prepared.forEach((p, i) => {
  const { ticket, signals, config } = p.json;
  const categories = config.categories;
  let ai = null;
  let aiError = '';

  // ---------- 1. Parse + validate the AI answer ----------
  const r = responses[i] ? responses[i].json : null;
  if (!r) aiError = 'No AI response';
  else if (r.error) aiError = String((r.error && (r.error.message || (r.error.error && r.error.error.message))) || r.error);
  else {
    const msg = r.choices && r.choices[0] && r.choices[0].message;
    if (!msg) aiError = 'Unexpected AI response shape';
    else if (msg.refusal) aiError = `Model refused: ${msg.refusal}`;
    else {
      try { ai = typeof msg.content === 'string' ? JSON.parse(msg.content) : msg.content; }
      catch (e) { aiError = 'AI returned invalid JSON'; }
    }
  }
  if (ai) {
    if (!categories[ai.category]) ai.category = 'other';
    if (!RANK[ai.priority]) ai.priority = 'P3';
    ai.confidence = clamp01(ai.confidence);
    ai.tags = Array.isArray(ai.tags) ? ai.tags.map(String).slice(0, 8) : [];
    ai.key_details = ai.key_details || {};
  }

  // ---------- 2. Fallback when the AI is unavailable ----------
  const source = ai ? 'ai' : 'rules';
  if (!ai) {
    const hay = `${ticket.subject}\n${ticket.text}`.toLowerCase();
    const hit = FALLBACK.find(([, re]) => re.test(hay));
    const category = hit && categories[hit[0]] ? hit[0] : 'other';
    ai = {
      category, priority: category === 'outage' || category === 'security' ? 'P2' : 'P3',
      priority_reason: 'AI unavailable, classified by keyword rules', sentiment: 'neutral', language: '',
      summary: (ticket.subject || ticket.text).slice(0, 160), customer_intent: '', key_details: {}, tags: ['ai-fallback'],
      churn_risk: /\bcancel/.test(hay), needs_human: true, injection_suspected: false, confidence: 0.3, suggested_reply: '',
    };
  }

  // ---------- 3. Hard rules on top of the AI ----------
  const reasons = [ai.priority_reason].filter(Boolean);
  let priority = ai.priority;
  if (signals.priorityFloor && RANK[signals.priorityFloor] < RANK[priority]) {
    priority = signals.priorityFloor; reasons.push(`raised to ${priority}: ${signals.floorReason}`);
  }
  if (signals.vip && priority !== 'P1') {
    const b = bump(priority);
    if (b !== priority) { priority = b; reasons.push('raised one level: VIP account'); }
  }
  if (ai.category === 'security') {
    const s = higher(priority, 'P2'); if (s !== priority) { priority = s; reasons.push('security tickets are at least P2'); }
  }
  if (ai.category === 'spam') priority = 'P4';
  if (signals.empty) { ai.category = 'other'; priority = 'P4'; reasons.push('empty ticket'); }

  const needsHuman = !!ai.needs_human || ai.confidence < config.minConfidence || !!ai.injection_suspected || source === 'rules';
  const reviewReasons = [
    source === 'rules' ? `AI failed: ${aiError}` : null,
    source === 'ai' && ai.confidence < config.minConfidence ? `low confidence (${Math.round(ai.confidence * 100)}%)` : null,
    ai.injection_suspected ? 'ticket tried to instruct the AI' : null,
  ].filter(Boolean);

  // ---------- 4. Team, SLA, duplicates ----------
  const teamKey = categories[ai.category].team;
  const team = teamKey ? (config.teams[teamKey] || { label: teamKey }) : null;
  const slackUrl = team ? (team.slackWebhookUrl || config.defaultSlackWebhookUrl || '') : '';
  const slaMinutes = config.sla[priority] || 1440;
  const slaDueAt = new Date(Date.parse(ticket.receivedAt) + slaMinutes * 60000).toISOString();

  const seen = state.seen || {};
  const windowMs = (config.duplicateWindowHours || 24) * 3600000;
  for (const k of Object.keys(seen)) if (now - seen[k].at > windowMs) delete seen[k];
  const prior = seen[signals.dedupeKey];
  const duplicateOf = prior && prior.id !== ticket.id ? prior.id : null;
  if (!prior) seen[signals.dedupeKey] = { id: ticket.id, at: now };
  state.seen = seen;

  // ---------- 5. Actions ----------
  const notify = ai.category !== 'spam' && (config.alertPriorities || []).includes(priority) && !!slackUrl && (!duplicateOf || priority === 'P1');
  const escalate = priority === 'P1' && !!config.escalationSlackWebhookUrl && !duplicateOf;
  const ar = config.autoReply || {};
  const autoReply = !!ar.enabled && (ar.categories || []).includes(ai.category) && ai.confidence >= (ar.minConfidence || 0.85)
    && !needsHuman && !ai.churn_risk && ai.sentiment !== 'very_negative' && RANK[priority] >= 3
    && !duplicateOf && !!ticket.email && !!ai.suggested_reply;

  // ---------- 6. Slack message ----------
  const se = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const title = `${PRIORITY_STYLE[priority]} ${priority} · ${ai.category.replace(/_/g, ' ')}${team ? ` → ${team.label}` : ''}`;
  const kd = Object.entries(ai.key_details || {}).filter(([, v]) => v).map(([k, v]) => `*${k.replace(/_/g, ' ')}:* ${se(v)}`);
  const flags = [
    signals.vip ? '⭐ VIP' : null, ai.churn_risk ? '⚠️ churn risk' : null, duplicateOf ? `🔁 duplicate of ${se(duplicateOf)}` : null,
    needsHuman ? `👀 needs review${reviewReasons.length ? `: ${se(reviewReasons.join(', '))}` : ''}` : null,
    signals.redactions.length ? `🔒 redacted: ${signals.redactions.join(', ')}` : null,
  ].filter(Boolean);
  const subjectLine = ticket.url ? `<${ticket.url}|${se(ticket.subject || ticket.id)}>` : se(ticket.subject || ticket.id);
  const blocks = [
    { type: 'header', text: { type: 'plain_text', text: title.slice(0, 150), emoji: true } },
    { type: 'section', text: { type: 'mrkdwn', text: `*${subjectLine}*\n${se(ai.summary)}` } },
    { type: 'section', fields: [
      { type: 'mrkdwn', text: `*Customer*\n${se(ticket.name || '—')}${ticket.email ? `\n${se(ticket.email)}` : ''}${ticket.plan ? ` · ${se(ticket.plan)}` : ''}` },
      { type: 'mrkdwn', text: `*Respond by*\n<!date^${Math.floor(Date.parse(slaDueAt) / 1000)}^{date_short_pretty} {time}|${slaDueAt}> (${slaMinutes < 60 ? `${slaMinutes} min` : `${slaMinutes / 60} h`})` },
      { type: 'mrkdwn', text: `*Sentiment*\n${SENTIMENT[ai.sentiment] || ''} ${se(ai.sentiment || 'unknown').replace('_', ' ')}${ai.language ? ` · ${se(ai.language)}` : ''}` },
      { type: 'mrkdwn', text: `*Ticket*\n${se(ticket.id)} · ${se(ticket.channel)}` },
    ] },
  ];
  if (kd.length) blocks.push({ type: 'section', text: { type: 'mrkdwn', text: kd.join('   ') } });
  if (reasons.length) blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: `Why ${priority}: ${se(reasons.join(' · ')).slice(0, 2900)}` }] });
  if (ai.suggested_reply) blocks.push({ type: 'section', text: { type: 'mrkdwn', text: `*Suggested reply*\n>${se(ai.suggested_reply).slice(0, 2700).replace(/\n/g, '\n>')}` } });
  if (flags.length) blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: flags.join('   ') }] });

  const response = {
    ticketId: ticket.id, category: ai.category, team: teamKey, priority, sentiment: ai.sentiment, language: ai.language,
    summary: ai.summary, intent: ai.customer_intent, keyDetails: ai.key_details, tags: ai.tags,
    slaDueAt, needsHuman, reviewReasons, churnRisk: !!ai.churn_risk, vip: signals.vip, duplicateOf,
    confidence: Math.round(ai.confidence * 100) / 100, suggestedReply: ai.suggested_reply, source,
    actions: { slack: notify, escalated: escalate, autoReply },
  };

  out.push({
    json: {
      ...response,
      ticket,
      notify, escalate, autoReply, slackUrl,
      escalationUrl: config.escalationSlackWebhookUrl,
      slack: { text: `${title}: ${ticket.subject || ai.summary}`, blocks },
      escalationSlack: { text: `🚨 P1 ticket: ${ticket.subject || ai.summary}`, blocks },
      reply: {
        to: ticket.email,
        subject: ticket.subject ? (/^re:/i.test(ticket.subject) ? ticket.subject : `Re: ${ticket.subject}`) : `Your request ${ticket.id}`,
        text: ai.suggested_reply,
        fromName: ar.fromName || `${config.companyName} Support`,
      },
      helpdesk: { priority: ZENDESK_PRIORITY[priority], tags: [`triage_${ai.category}`, `triage_${priority.toLowerCase()}`, ...(needsHuman ? ['triage_review'] : []), ...(ai.churn_risk ? ['churn_risk'] : [])] },
      response,
    },
  });
});

return out;
