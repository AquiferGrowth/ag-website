import entries from '../data/videoTestimonials.json';

// Video testimonials are data-driven: add an entry to src/data/videoTestimonials.json
// and it appears wherever <VideoTestimonials /> is placed. Entries stay hidden until
// `published` is true AND they have a `video`, so a half-filled entry never goes live.

export interface VideoTestimonialEntry {
	id: string;
	published: boolean;
	name: string;
	role?: string;
	company?: string;
	/** One or two sentences pulled from the video, shown beside it */
	quote: string;
	/** A file path under /public (e.g. "/videos/client.mp4") or a YouTube / Vimeo link */
	video: string;
	/** Still frame shown before play, e.g. "/videos/client-poster.jpg". Strongly recommended. */
	poster?: string;
	/** "16:9" (default), "9:16" for a phone recording, "1:1" or "4:5" */
	aspect?: string;
	/** Shown on the poster, e.g. "1:24" */
	duration?: string;
	/** Optional WebVTT captions file for self-hosted video */
	captions?: string;
	/** YYYY-MM-DD the video was recorded or published */
	date?: string;
	/** Also show in the homepage social proof section */
	showOnHomepage?: boolean;
}

export type VideoSource =
	| { kind: 'file'; src: string }
	| { kind: 'youtube'; id: string; embed: string; watch: string; thumbnail: string }
	| { kind: 'vimeo'; id: string; embed: string; watch: string };

export function parseVideoSource(url: string): VideoSource {
	const youtube = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
	if (youtube) {
		const id = youtube[1];
		return {
			kind: 'youtube',
			id,
			embed: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
			watch: `https://www.youtube.com/watch?v=${id}`,
			thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
		};
	}
	const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
	if (vimeo) {
		const id = vimeo[1];
		return {
			kind: 'vimeo',
			id,
			embed: `https://player.vimeo.com/video/${id}?autoplay=1`,
			watch: `https://vimeo.com/${id}`,
		};
	}
	return { kind: 'file', src: url };
}

const ASPECTS: Record<string, { ratio: string; portrait: boolean }> = {
	'16:9': { ratio: '16 / 9', portrait: false },
	'4:3': { ratio: '4 / 3', portrait: false },
	'1:1': { ratio: '1 / 1', portrait: true },
	'4:5': { ratio: '4 / 5', portrait: true },
	'9:16': { ratio: '9 / 16', portrait: true },
};

export function aspectOf(entry: VideoTestimonialEntry) {
	return ASPECTS[entry.aspect ?? '16:9'] ?? ASPECTS['16:9'];
}

/** Published entries that actually have a video, in file order */
export function getVideoTestimonials(options: { homepageOnly?: boolean } = {}): VideoTestimonialEntry[] {
	return (entries as VideoTestimonialEntry[])
		.filter((e) => e.published === true && typeof e.video === 'string' && e.video.trim() !== '')
		.filter((e) => !options.homepageOnly || e.showOnHomepage === true);
}

/** "1:24" -> "PT1M24S" for structured data */
function isoDuration(duration?: string) {
	const parts = (duration ?? '').split(':').map(Number);
	if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) return undefined;
	const [s, m, h = 0] = parts.reverse();
	return `PT${h ? `${h}H` : ''}${m}M${s}S`;
}

/** schema.org VideoObject for search engines. Only for entries with a poster and a date, which Google requires. */
export function videoStructuredData(entry: VideoTestimonialEntry, site: URL | string) {
	const source = parseVideoSource(entry.video);
	const poster = entry.poster ?? (source.kind === 'youtube' ? source.thumbnail : undefined);
	if (!poster || !entry.date) return null;
	const absolute = (path: string) => new URL(path, site).toString();
	return {
		'@context': 'https://schema.org',
		'@type': 'VideoObject',
		name: `${entry.name}${entry.company ? `, ${entry.company}` : ''} on working with AquiferGrowth`,
		description: entry.quote,
		thumbnailUrl: absolute(poster),
		uploadDate: entry.date,
		...(isoDuration(entry.duration) ? { duration: isoDuration(entry.duration) } : {}),
		...(source.kind === 'file' ? { contentUrl: absolute(source.src) } : { embedUrl: source.embed.split('?')[0] }),
	};
}
