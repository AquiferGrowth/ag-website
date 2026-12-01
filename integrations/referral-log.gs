/**
 * Referral lead log for the "Aquifer Referral Leads" Google Sheet.
 *
 * This is Google Apps Script, not part of the website build. It lives in the sheet
 * (Extensions > Apps Script) and is deployed there as a web app. Both websites send
 * each "Referral Intro Form" submission to the web app URL, and each one becomes a
 * row on that site's tab. This copy in the repo is the source of truth for the code.
 *
 * Accepted request bodies (JSON, any content type):
 *   1. Flat, as sent by the AquiferGrowth Worker:
 *        { "site": "AquiferGrowth" | "AquiferCFO", "form": "Referral Intro Form",
 *          "Referral Code": "...", "First Name": "...", "Last Name": "...", "Email": "...",
 *          "Phone": "...", "Company": "...", "What would you like help with?": "...",
 *          "Page": "...", "submittedAt": "ISO date" }
 *   2. A Webflow form-submission webhook, which always goes to the AquiferCFO tab.
 *      Submissions of any other Webflow form are ignored.
 */

const TABS = { growth: 'AquiferGrowth', cfo: 'AquiferCFO' };
const FORM_NAME = 'Referral Intro Form';

function doPost(e) {
  try {
    const lead = readLead(JSON.parse(e.postData.contents));
    if (!lead) return reply({ ok: true, skipped: 'not a ' + FORM_NAME + ' submission' });
    appendLead(lead);
    return reply({ ok: true, tab: lead.tab });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

// Lets you open the web app URL in a browser to confirm it is deployed.
function doGet() {
  return reply({ ok: true, service: 'Aquifer referral lead log' });
}

const normalize = (text) => String(text).toLowerCase().replace(/[^a-z0-9]/g, '');

// First non-empty value among the candidate field names, ignoring case, spaces and punctuation.
function pick(fields, candidates) {
  const byKey = {};
  Object.keys(fields).forEach((key) => { byKey[normalize(key)] = fields[key]; });
  for (const name of candidates) {
    const value = byKey[name];
    if (value !== undefined && value !== null && String(value).trim() !== '') return String(value).trim();
  }
  return '';
}

function readLead(body) {
  // Webflow sends { triggerType, payload: { name, data, submittedAt } }; older sites send { name, data, d }.
  const webflow = body && body.payload && body.payload.data ? body.payload : (body && body.data && body.name ? body : null);

  let fields, tab, submitted;
  if (webflow) {
    if (normalize(webflow.name) !== normalize(FORM_NAME)) return null;
    fields = webflow.data;
    tab = TABS.cfo;
    submitted = webflow.submittedAt || webflow.d;
  } else {
    if (normalize(body.form || '') !== normalize(FORM_NAME)) return null;
    const site = normalize(body.site || '');
    if (site === normalize(TABS.cfo)) tab = TABS.cfo;
    else if (site === normalize(TABS.growth)) tab = TABS.growth;
    else throw new Error('Unknown site "' + body.site + '". Send "AquiferGrowth" or "AquiferCFO".');
    fields = body;
    submitted = body.submittedAt;
  }

  const when = submitted ? new Date(submitted) : new Date();
  return {
    tab: tab,
    when: isNaN(when.getTime()) ? new Date() : when,
    values: [
      pick(fields, ['referralcode', 'referral', 'ref']) || 'none',
      pick(fields, ['firstname', 'first', 'name', 'fullname']),
      pick(fields, ['lastname', 'last', 'surname']),
      pick(fields, ['email', 'workemail', 'emailaddress']),
      pick(fields, ['phone', 'phonenumber', 'mobile']),
      pick(fields, ['company', 'companyname', 'organization', 'business']),
      pick(fields, ['whatwouldyoulikehelpwith', 'message', 'help', 'details', 'comments', 'notes']),
      pick(fields, ['page', 'pageurl', 'url']),
    ],
  };
}

// A leading apostrophe makes Sheets store the value as plain text, so a phone number
// like "+1 416..." or anything starting with "=" can never run as a formula.
const asText = (value) => (value === '' ? '' : "'" + String(value).slice(0, 2000));

function appendLead(lead) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(lead.tab);
    if (!sheet) throw new Error('Tab "' + lead.tab + '" is missing from the spreadsheet.');
    // Columns: Submitted | Referral code | First | Last | Email | Phone | Company | Help with | Page | Status
    const row = [lead.when].concat(lead.values.map(asText), ['New']);
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, row.length).setValues([row]);
  } finally {
    lock.releaseLock();
  }
}

function reply(result) {
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
