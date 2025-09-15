(function() {
	// Theme toggle with persistence
	const THEME_KEY = 'arch_theme';
	const html = document.documentElement;
	const themeToggle = document.getElementById('themeToggle');
	const storedTheme = localStorage.getItem(THEME_KEY);
	if (storedTheme) html.setAttribute('data-theme', storedTheme);
	const updateThemeIcon = () => {
		const isDark = html.getAttribute('data-theme') === 'dark';
		themeToggle.textContent = isDark ? '☀️' : '🌙';
	};
	updateThemeIcon();
	if (themeToggle) {
		themeToggle.addEventListener('click', () => {
			const isDark = html.getAttribute('data-theme') === 'dark';
			html.setAttribute('data-theme', isDark ? 'light' : 'dark');
			localStorage.setItem(THEME_KEY, isDark ? 'light' : 'dark');
			updateThemeIcon();
		});
	}

	// Print to PDF
	const printBtn = document.getElementById('printBtn');
	if (printBtn) printBtn.addEventListener('click', () => window.print());

	// Mobile nav toggle
	const mobileMenuToggle = document.getElementById('mobileMenuToggle');
	const sideNav = document.getElementById('sideNav');
	if (mobileMenuToggle && sideNav) {
		mobileMenuToggle.addEventListener('click', () => {
			const isOpen = sideNav.classList.toggle('open');
			mobileMenuToggle.setAttribute('aria-expanded', String(isOpen));
		});
		// Close on link click (mobile)
		document.querySelectorAll('#sideNav a').forEach(a => a.addEventListener('click', () => {
			sideNav.classList.remove('open');
			mobileMenuToggle.setAttribute('aria-expanded', 'false');
		}));
	}

	// Build sidebar active state on scroll/section change
	const sideLinks = Array.from(document.querySelectorAll('.side-nav a'));
	const setActiveNav = (anchor) => {
		sideLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === `#${anchor}`));
	};

	// Make sidebar links control navigation
	sideLinks.forEach(link => {
		link.addEventListener('click', (e) => {
			e.preventDefault();
			const anchor = link.getAttribute('href').replace('#','');
			if (window.fullpage_api && typeof window.fullpage_api.moveTo === 'function') {
				window.fullpage_api.moveTo(anchor);
			} else {
				// Fallback: smooth scroll to the target section element
				const target = document.querySelector(`.section[data-anchor="${anchor}"]`);
				if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
				location.hash = anchor;
			}
		});
	});

	// Inline-load SVGs to keep vectors crisp and enable pan/zoom
	async function inlineLoadSvg(stage) {
		const src = stage.getAttribute('data-src');
		if (!src) return;
		try {
			stage.innerHTML = '<div style="padding:12px;color:#94a3b8">Memuat diagram…</div>';
			const res = await fetch(src);
			const rawText = await res.text();
			// Strip XML declaration / DOCTYPE which can break innerHTML parsing
			const cleanedText = rawText
				.replace(/<\?xml[\s\S]*?\?>/gi, '')
				.replace(/<!DOCTYPE[\s\S]*?>/gi, '');
			// Parse as real SVG document for robustness
			const parser = new DOMParser();
			const doc = parser.parseFromString(cleanedText, 'image/svg+xml');
			const parserErr = doc.getElementsByTagName('parsererror');
			const parsedSvg = doc.documentElement;
			if (!parsedSvg || parsedSvg.nodeName.toLowerCase() !== 'svg' || parserErr.length) {
				// Fallback to <object> loader if parsing fails
				return loadSvgViaObject(stage, src);
			}
			stage.innerHTML = '';
			const imported = document.importNode(parsedSvg, true);
			stage.appendChild(imported);
			adjustContainerSize(stage, imported);
			setupPanzoom(stage, imported);
		} catch (e) {
			console.error('Gagal memuat/parse SVG (fetch):', src, e);
			loadSvgViaObject(stage, src);
		}
	}

	function loadSvgViaObject(stage, src) {
		stage.innerHTML = '';
		const obj = document.createElement('object');
		obj.type = 'image/svg+xml';
		obj.data = src;
		obj.style.width = '100%';
		obj.style.height = '100%';
		obj.setAttribute('aria-label', 'Diagram');
		stage.appendChild(obj);
		// Try to inline after load for best pan/zoom; else panzoom the object itself
		obj.addEventListener('load', () => {
			try {
				const innerDoc = obj.contentDocument;
				const innerSvg = innerDoc && innerDoc.documentElement;
				if (innerSvg && innerSvg.nodeName.toLowerCase() === 'svg') {
					const imported = document.importNode(innerSvg, true);
					stage.replaceChild(imported, obj);
					adjustContainerSize(stage, imported);
					setupPanzoom(stage, imported);
					return;
				}
			} catch (e) {
				console.warn('Tidak bisa inline dari object, gunakan panzoom pada object:', e);
			}
			// Fallback: panzoom the object element
			try {
				let pz = Panzoom(obj, { contain: 'outside', maxScale: 8, minScale: 0.5, cursor: 'grab' });
				stage.addEventListener('wheel', pz.zoomWithWheel);
				stage.addEventListener('mousedown', () => obj.style.cursor = 'grabbing');
				stage.addEventListener('mouseup', () => obj.style.cursor = 'grab');
				// Try to size by reading object content viewBox if same-origin
				try {
					const innerDoc = obj.contentDocument; const innerSvg = innerDoc && innerDoc.documentElement;
					if (innerSvg) adjustContainerSize(stage, innerSvg);
				} catch(_) {}
			} catch (_) {}
		});
		obj.addEventListener('error', () => {
			stage.innerHTML = '<div style="padding:12px">Gagal memuat SVG.</div>';
		});
	}

	function setupPanzoom(container, svgEl) {
		// Normalize SVG for perfect embedding
		if (!svgEl.getAttribute('viewBox')) {
			const w = parseFloat(svgEl.getAttribute('width')) || 1200;
			const h = parseFloat(svgEl.getAttribute('height')) || 800;
			svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
		}
		svgEl.setAttribute('preserveAspectRatio', 'none');
		// Let SVG fill the container naturally
		svgEl.style.width = '100%';
		svgEl.style.height = '100%';

		// Enable Panzoom if available, but don't fail hard if not
		let panzoom = null;
		try {
			panzoom = Panzoom(svgEl, {
			contain: 'outside',
			maxScale: 8,
			minScale: 0.5,
			cursor: 'grab'
			});
			container.addEventListener('wheel', panzoom.zoomWithWheel, { passive: false });
			container.addEventListener('mousedown', () => svgEl.style.cursor = 'grabbing');
			container.addEventListener('mouseup', () => svgEl.style.cursor = 'grab');

			// Prevent page scroll while interacting with diagram
			const prevent = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
			['wheel','touchstart','touchmove','mousedown'].forEach(evt => {
				container.addEventListener(evt, prevent, { passive: false });
			});
			// Temporarily disable FullPage scrolling when hovering/touching the diagram
			const disableFP = () => { try { window.fullpage_api?.setAllowScrolling(false); } catch(_) {} };
			const enableFP = () => { try { window.fullpage_api?.setAllowScrolling(true); } catch(_) {} };
			container.addEventListener('mouseenter', disableFP);
			container.addEventListener('mouseleave', enableFP);
			container.addEventListener('touchstart', disableFP, { passive: false });
			container.addEventListener('touchend', enableFP, { passive: false });
		} catch (_) {
			// Panzoom not available; still show SVG.
		}
	}

	function adjustContainerSize(stage, svgEl) {
		try {
			const wrapper = stage.closest('.svg-wrapper');
			if (!wrapper) return;
			let vb = svgEl.getAttribute('viewBox');
			let w = 0, h = 0;
			if (vb) {
				const parts = vb.split(/\s+/).map(Number);
				if (parts.length === 4) { w = Math.max(1, parts[2]); h = Math.max(1, parts[3]); }
			}
			if (!w || !h) {
				w = parseFloat(svgEl.getAttribute('width')) || 1200;
				h = parseFloat(svgEl.getAttribute('height')) || 800;
			}
			const ratio = w / h;
			wrapper.style.aspectRatio = `${w} / ${h}`;
			wrapper.style.height = 'auto';
			stage.style.height = 'auto';
			// Limit max height to viewport while preserving ratio
			wrapper.style.maxHeight = '90vh';
		} catch (_) {}
	}


	// Initialize FullPage.js
	let fpInstance = null;
	function initFullpage() {
		if (fpInstance) return;
		fpInstance = new fullpage('#fullpage', {
			licenseKey: 'OPEN-SOURCE-GPLV3',
			anchors: ['overview','high-level','data-flow-a','data-flow-b','process-flow','api-arch','security','infrastructure','testing'],
			navigation: true,
			navigationPosition: 'right',
			scrollBar: true,
			afterLoad: function(origin, destination) {
				setActiveNav(destination.anchor);
			}
		});
	}

	// Load all SVG stages and comments
	function initStages() {
		const stages = Array.from(document.querySelectorAll('.svg-stage'));
		stages.forEach(inlineLoadSvg);
	}

	// Download PDF link triggers print (users can Save as PDF)
	const downloadPdfLink = document.getElementById('downloadPdfLink');
	if (downloadPdfLink) downloadPdfLink.addEventListener('click', (e) => { e.preventDefault(); window.print(); });

	// Boot
	document.addEventListener('DOMContentLoaded', () => {
		initStages();
		initFullpage();
		// If URL has hash, sync active nav
		const current = location.hash.replace('#','') || 'overview';
		setActiveNav(current);
	});
})();


