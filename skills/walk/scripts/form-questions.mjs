#!/usr/bin/env node
// Read a job posting and its application-form questions. Read-only: never fills or submits.
// Usage: node form-questions.mjs <url> [<url> ...]   -> JSON array on stdout
// Supports Greenhouse, Ashby and Lever. Anything else returns status "unsupported".

const UA = { 'user-agent': 'Mozilla/5.0' };
const STANDARD = /^(legal |preferred |full )*(first |last |middle |and )*name\b|^please provide your full name|^where are you (located|based)|^if (yes|you (chose|selected))|please (specify|write|enter) .{0,10}n\/a|enter .n\/a|^e-?mail|^phone|^resume|^cv\b|linkedin|github|^(personal |other )?website|portfolio|twitter|^x (profile|url)|location|address|sponsorship|authori[sz]ed to work|work authori[sz]ation|visa|relocat|salary|compensation|start date|earliest you|notice period|deadline|how did you hear|gender|race|ethnic|veteran|disab|pronoun|hispanic|privacy|arbitration|acknowledg|consent|interviewed at|current company|school|degree|personal preferences|office|on-?site|in-person|hybrid/i;

const text = (h = '') => h
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'").replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')
  .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<\/(p|li|h\d|div)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

async function get(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { ...UA, ...opts.headers }, signal: AbortSignal.timeout(20000) });
  if (r.status === 404 || r.status === 410) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r;
}

async function greenhouse(board, id) {
  const r = await get(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}?questions=true`);
  if (!r) return null;
  const j = await r.json();
  return {
    title: j.title, location: j.location?.name, description: text(j.content),
    questions: (j.questions || []).map(q => ({
      label: text(q.label), help: text(q.description || ''), required: !!q.required,
      type: q.fields.some(f => f.type === 'input_file') ? 'file' : q.fields[0]?.type,
      options: (q.fields[0]?.values || []).map(v => v.label),
    })),
  };
}

async function ashby(org, id) {
  const query = `query ApiJobPosting($o: String!, $j: String!) { jobPosting(organizationHostedJobsPageName: $o, jobPostingId: $j) { title locationName descriptionHtml applicationForm { sections { fieldEntries { field isRequired descriptionHtml } } } } }`;
  const r = await get('https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ operationName: 'ApiJobPosting', variables: { o: org, j: id }, query }),
  });
  const body = await r?.json();
  if (body?.errors) throw new Error(body.errors[0].message);
  const j = body?.data?.jobPosting;
  if (!j) return null;
  return {
    title: j.title, location: j.locationName, description: text(j.descriptionHtml),
    questions: j.applicationForm.sections.flatMap(s => s.fieldEntries).map(e => ({
      label: e.field.title, help: text(e.descriptionHtml || ''), required: e.isRequired,
      type: e.field.type, options: (e.field.selectableValues || []).map(v => v.label),
    })),
  };
}

async function lever(org, id) {
  const p = await get(`https://api.lever.co/v0/postings/${org}/${id}`);
  if (!p) return null;
  const j = await p.json();
  const a = await get(`https://jobs.lever.co/${org}/${id}/apply`);
  const html = a ? await a.text() : '';
  const questions = [];
  for (const block of html.split(/<li[^>]*class="[^"]*application-question/).slice(1)) {
    const m = block.match(/class="[^"]*application-label[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    if (!m) continue;
    const label = text(m[1]);
    questions.push({
      label: label.replace(/\s*✱\s*$/, ''), help: '', required: label.includes('✱'),
      type: /<textarea/.test(block) ? 'textarea' : /type="file"/.test(block) ? 'file' : /type="(radio|checkbox)"|<select/.test(block) ? 'select' : 'text', options: [],
    });
  }
  if (/name="comments"/.test(html)) questions.push({ label: 'Additional information (cover letter box)', help: '', required: false, type: 'textarea', options: [] });
  return { title: j.text, location: j.categories?.location, description: text([j.description, ...(j.lists || []).map(l => `${l.text}\n${l.content}`), j.additional].join('\n')), questions };
}

function route(url) {
  const u = new URL(url), p = u.pathname.split('/').filter(Boolean);
  if (/greenhouse\.io$/.test(u.hostname)) {
    const board = u.searchParams.get('for') || p[0];
    const id = u.searchParams.get('token') || u.searchParams.get('gh_jid') || p[p.indexOf('jobs') + 1];
    return () => greenhouse(board, id);
  }
  if (u.hostname === 'jobs.ashbyhq.com') return () => ashby(decodeURIComponent(p[0]), p[1]);
  if (u.hostname === 'jobs.lever.co') return () => lever(p[0], p[1]);
  // Company careers page wrapping Greenhouse: the board name is usually the domain name.
  if (u.searchParams.get('gh_jid')) return () => greenhouse(u.hostname.split('.').at(-2), u.searchParams.get('gh_jid'));
  return null;
}

async function read(url) {
  try {
    const run = route(url);
    if (!run) return { url, status: 'unsupported' };
    const job = await run();
    if (!job) return { url, status: 'gone' };
    const cover = q => /cover letter/i.test(q.label);
    const free = q => /textarea|LongText|RichText|input_text|^text$|^String$/i.test(q.type || '');
    const written = job.questions.filter(q => !cover(q) && free(q) && !STANDARD.test(q.label));
    const mentionsAI = l => /\bAI\b|ChatGPT|\bLLMs?\b|Claude/.test(l);
    const aiNote = [
      // On a question, any rule about AI use, or a question addressed to AI tools.
      ...job.questions.map(q => `${q.label} ${q.help}`.trim()).filter(l => mentionsAI(l) && /do not use|don.t use|without (using|the use|the help|ai\b)|own words|refrain|ai polic|ai (tool|assistant|agent|model).{0,30}(writ|help|fill|read)|if you.re an? (ai|llm)/i.test(l)),
      ...job.description.split('\n').filter(l => mentionsAI(l) && /appl(y|ying|ication)/i.test(l) && /do not use|don.t use|without (using|the use)|own words|refrain|polic/i.test(l)),
    ];
    return {
      url, status: 'open', title: job.title, location: job.location, written,
      coverLetter: job.questions.filter(cover).map(q => ({ label: q.label, required: q.required })),
      otherFields: job.questions.filter(q => !written.includes(q) && !cover(q)).map(q => q.label),
      aiNote, description: job.description,
    };
  } catch (e) { return { url, status: 'error', error: e.message }; }
}

const urls = process.argv.slice(2);
if (!urls.length) { console.error('usage: node form-questions.mjs <url> ...'); process.exit(1); }
console.log(JSON.stringify(await Promise.all(urls.map(read)), null, 2));
