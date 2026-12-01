// "Referral Intro Form" endpoint: POST /api/referral-intro
//
// The site is static, so this Worker route is the form backend for /get-started.
// It validates the submission and emails it. Nothing here is partner-specific:
// the referral code arrives with the submission and decides who is notified.
//
// Configuration (Cloudflare dashboard > Workers > ag-website-git > Settings >
// Variables and Secrets; add each one as a *Secret* so deploys never wipe it):
//
//   RESEND_API_KEY           Resend API key used to send the notification email.
//   REFERRAL_NOTIFY_TO       Set in wrangler.toml, not the dashboard. Comma-separated
//                            addresses that get EVERY submission
//                            of this form (e.g. Rich).
//   REFERRAL_PARTNER_EMAILS  JSON map of referral code -> address(es) that only
//                            get submissions carrying that code, e.g.
//                            {"jay":"jay@example.com"}. Optional.
//   REFERRAL_FROM_EMAIL      Sender, on a domain verified in Resend. Optional,
//                            defaults to DEFAULT_FROM below.
//   REFERRAL_WEBHOOK_URL     Optional. Web app URL of integrations/referral-log.gs,
//                            which adds each submission to the leads Google Sheet

export const FORM_NAME = 'Referral Intro Form';
const DEFAULT_FROM = 'AquiferGrowth Referrals <referrals@aquifergrowth.com>';
const MAX_BODY_BYTES = 10_000;

const json = (status, body) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
	});

const clip = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Same rule as the page script: lowercase letters, digits, dash, underscore.
export const cleanReferralCode = (value) =>
	(typeof value === 'string' ? value : '')
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9_-]/g, '')
		.slice(0, 64) || 'none';

const splitEmails = (value) =>
	(Array.isArray(value) ? value : String(value ?? '').split(','))
		.map((s) => String(s).trim())
		.filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));

function partnerRecipients(env, code) {
	if (!env.REFERRAL_PARTNER_EMAILS || code === 'none') return [];
	try {
		const map = JSON.parse(env.REFERRAL_PARTNER_EMAILS);
		const key = Object.keys(map).find((k) => cleanReferralCode(k) === code);
		return key ? splitEmails(map[key]) : [];
	} catch {
		console.error('referral-intro: REFERRAL_PARTNER_EMAILS is not valid JSON');
		return [];
	}
}

function parseSubmission(data) {
	const s = {
		firstName: clip(data.firstName, 80),
		lastName: clip(data.lastName, 80),
		email: clip(data.email, 160),
		phone: clip(data.phone, 40),
		company: clip(data.company, 160),
		message: clip(data.message, 2000),
		consent: data.consent === true,
		referralCode: cleanReferralCode(data.referralCode),
		pageUrl: clip(data.pageUrl, 300),
	};
	const missing = [];
	if (!s.firstName) missing.push('firstName');
	if (!s.lastName) missing.push('lastName');
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email)) missing.push('email');
	if (s.phone.replace(/\D/g, '').length < 7) missing.push('phone');
	if (!s.company) missing.push('company');
	if (!s.consent) missing.push('consent');
	return { submission: s, missing };
}

function emailText(s, submittedAt) {
	return [
		`New submission: ${FORM_NAME}`,
		'',
		`Referral Code: ${s.referralCode}`,
		'',
		`First Name: ${s.firstName}`,
		`Last Name: ${s.lastName}`,
		`Email: ${s.email}`,
		`Phone: ${s.phone}`,
		`Company: ${s.company}`,
		`What would you like help with?: ${s.message || '(left blank)'}`,
		`Consent to be contacted: yes`,
		'',
		`Submitted: ${submittedAt}`,
		`Page: ${s.pageUrl || '(unknown)'}`,
		'',
		'Reply to this email to reach the prospect directly.',
	].join('\n');
}

async function sendEmail(env, s, submittedAt) {
	const to = [...new Set([...splitEmails(env.REFERRAL_NOTIFY_TO), ...partnerRecipients(env, s.referralCode)])];
	if (!env.RESEND_API_KEY || to.length === 0) return { configured: false, ok: false };

	const res = await fetch('https://api.resend.com/emails', {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${env.RESEND_API_KEY}`,
			'Content-Type': 'application/json',
		},
		// One message to everyone owed this submission, so a reply-all keeps them in the loop.
		body: JSON.stringify({
			from: env.REFERRAL_FROM_EMAIL || DEFAULT_FROM,
			to,
			reply_to: s.email,
			subject: `[${FORM_NAME}] ${s.firstName} ${s.lastName}, ${s.company} (ref: ${s.referralCode})`,
			text: emailText(s, submittedAt),
		}),
	});
	if (!res.ok) {
		console.error(`referral-intro: Resend responded ${res.status}: ${(await res.text()).slice(0, 300)}`);
	}
	return { configured: true, ok: res.ok };
}

async function sendWebhook(env, s, submittedAt) {
	if (!env.REFERRAL_WEBHOOK_URL) return { configured: false, ok: false };
	const res = await fetch(env.REFERRAL_WEBHOOK_URL, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			site: 'AquiferGrowth',
			form: FORM_NAME,
			submittedAt,
			'Referral Code': s.referralCode,
			'First Name': s.firstName,
			'Last Name': s.lastName,
			Email: s.email,
			Phone: s.phone,
			Company: s.company,
			'What would you like help with?': s.message,
			Consent: true,
			Page: s.pageUrl,
		}),
	});
	// The lead-log script always answers 200 and reports failure in its JSON body,
	// so read the body as well as the status.
	const result = await res.json().catch(() => null);
	const ok = res.ok && result?.ok !== false;
	if (!ok) console.error(`referral-intro: webhook responded ${res.status} ${JSON.stringify(result)}`);
	return { configured: true, ok };
}

export async function handleReferralIntro(request, env) {
	if (request.method !== 'POST') {
		return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
	}

	// Only accept posts from our own pages.
	const origin = request.headers.get('Origin');
	if (origin) {
		let sameSite = false;
		try {
			sameSite = new URL(origin).host === new URL(request.url).host;
		} catch {
			// "null" or malformed Origin: treat as cross-site
		}
		if (!sameSite) return json(403, { ok: false, error: 'forbidden' });
	}

	const raw = await request.text();
	if (raw.length > MAX_BODY_BYTES) return json(413, { ok: false, error: 'too_large' });

	let data;
	try {
		data = JSON.parse(raw);
	} catch {
		return json(400, { ok: false, error: 'invalid_json' });
	}
	if (!data || typeof data !== 'object') return json(400, { ok: false, error: 'invalid_json' });

	// Honeypot: real visitors never see or fill this field. Pretend it worked.
	if (clip(data.website, 200)) return json(200, { ok: true });

	const { submission, missing } = parseSubmission(data);
	if (missing.length) return json(422, { ok: false, error: 'invalid_fields', fields: missing });

	const submittedAt = new Date().toISOString();
	const results = await Promise.all(
		[sendEmail, sendWebhook].map((deliver) =>
			deliver(env, submission, submittedAt).catch((err) => {
				console.error(`referral-intro: delivery threw: ${err}`);
				return { configured: true, ok: false };
			}),
		),
	);

	if (results.some((r) => r.ok)) {
		// Report each channel so a broken email or sheet hookup shows up in a test.
		const status = (r) => (r.ok ? 'ok' : r.configured ? 'failed' : 'off');
		const [email, sheet] = results.map(status);
		console.log(`referral-intro: delivered (ref: ${submission.referralCode}, email: ${email}, sheet: ${sheet})`);
		return json(200, { ok: true, email, sheet });
	}

	// Nothing was delivered. Log the lead so it can be recovered from Workers Logs.
	console.error(`referral-intro: UNDELIVERED submission ${JSON.stringify({ submittedAt, ...submission })}`);
	const configured = results.some((r) => r.configured);
	if (configured) return json(502, { ok: false, error: 'delivery_failed' });

	// Name the settings this deployment cannot see (names only, never values), so a
	// half-finished setup can be diagnosed from the response.
	const missingSettings = [];
	if (!env.RESEND_API_KEY) missingSettings.push('RESEND_API_KEY');
	if (splitEmails(env.REFERRAL_NOTIFY_TO).length === 0) missingSettings.push('REFERRAL_NOTIFY_TO');
	return json(503, { ok: false, error: 'not_configured', missing: missingSettings });
}
