// See src/lib/ext.js — Gecko only returns promises from `browser.*`.
const ext = globalThis.browser ?? globalThis.chrome;

document.getElementById('open').addEventListener('click', async () => {
	await ext.runtime.sendMessage({ type: 'open-archive' });
	window.close();
});

(async () => {
	const tabs = await ext.tabs.query({ url: ['*://*.tiktok.com/*'] });
	document.getElementById('status').textContent = tabs.length
		? `${tabs.length} TikTok tab${tabs.length > 1 ? 's' : ''} open.`
		: 'No TikTok tab open — the archive page will open one for you.';
})();

// ------------------------------------------------- the Library elsewhere

/**
 * The tab's address, when it could be the helper's Library reached through a
 * name of the user's own: then the popup offers to make it live there. The
 * address is kept under `libraryAlso` and granted as an optional host
 * permission; the background registers the bridge for it and reloads the tab.
 */
const LIBRARY_ALSO_KEY = 'libraryAlso';

function libraryPattern(url) {
	let u;
	try {
		u = new URL(url);
	} catch {
		return null;
	}
	if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
	// Already live there, through the manifest.
	if (u.hostname === '127.0.0.1') return null;
	if (/(^|\.)tiktok\.com$/.test(u.hostname)) return null;
	return `${u.protocol}//${u.hostname}/*`;
}

async function libraryAlso() {
	return (await ext.storage.local.get(LIBRARY_ALSO_KEY))[LIBRARY_ALSO_KEY] || [];
}

(async () => {
	// Firefox has no bridge to register; there the Library stays a snapshot.
	if (!ext.permissions || !ext.scripting || !ext.scripting.registerContentScripts) return;
	const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
	const pattern = tab && libraryPattern(tab.url);
	if (!pattern) return;
	const host = new URL(tab.url).host;
	const text = document.getElementById('hereText');
	const button = document.getElementById('hereButton');
	const on = (await libraryAlso()).includes(pattern) && (await ext.permissions.contains({ origins: [pattern] }));

	if (on) {
		text.innerHTML = 'The Library is live at <code></code>.';
		text.querySelector('code').textContent = host;
		button.textContent = 'Stop';
		button.className = 'quiet';
		button.addEventListener('click', async () => {
			await ext.storage.local.set({ [LIBRARY_ALSO_KEY]: (await libraryAlso()).filter((p) => p !== pattern) });
			await ext.permissions.remove({ origins: [pattern] }).catch(() => {});
			ext.tabs.reload(tab.id);
			window.close();
		});
	} else {
		text.innerHTML = 'Is this tab your Library, at an address of your own? Make it live here, like at 127.0.0.1.';
		button.textContent = `Make the Library live at ${host}`;
		button.addEventListener('click', async () => {
			// Asked straight from the click, before anything else is awaited: the
			// browser only shows its prompt while the click is still being handled.
			// Writing the address first would lose that. The popup usually closes
			// when the prompt opens, so on a yes the background carries on from
			// permissions.onAdded — it reads the list then, hence the write right
			// after, which lands before the user can answer.
			const asking = ext.permissions.request({ origins: [pattern] });
			const listed = await libraryAlso();
			if (!listed.includes(pattern)) await ext.storage.local.set({ [LIBRARY_ALSO_KEY]: [...listed, pattern] });
			let allowed = false;
			try {
				allowed = await asking;
			} catch (_) {}
			if (!allowed) {
				await ext.storage.local.set({ [LIBRARY_ALSO_KEY]: (await libraryAlso()).filter((p) => p !== pattern) });
				document.getElementById('status').textContent = 'Not changed: the browser wasn\u2019t allowed onto this address.';
			}
		});
	}
	document.getElementById('here').hidden = false;
})();
