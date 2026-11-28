"use client";

/**
 * A lecture's slides, one page at a time (v4.0, V-107). The page is shown
 * large, as Learn's slide panel shows it, with Previous and Next, the arrow
 * keys and a box to go to a page. Beside it are the lecture's ideas in the
 * map's order, each with the pages it is taught on: a tap jumps there, and
 * the idea whose pages hold the page on screen is marked. On a narrow window
 * the ideas sit above the page.
 *
 * It replaces a row to open for every page (120 rows for a 120-page deck).
 * The controls sit above the page and stay in view: a page of A4 notes at
 * full width is taller than the window, so controls beneath it would be
 * off the screen.
 */

import { useEffect, useRef, useState } from "react";
import { SLIDES_COPY, ideasOnPage, nearestSlide, pagesLabel, slidePosition, viewerIdeas } from "@/src/core";
import type { ConceptMapData, SlideSection } from "./api";
import { Icon } from "./icons";
import { SlidePage } from "./slide-page";

export function SlidesViewer({ lectureId, slides, hasPdf, map, page, onPage }: { lectureId: string; slides: SlideSection[]; hasPdf: boolean; map: ConceptMapData | null; page: number | null; onPage: (n: number) => void }) {
	const numbers = slides.map((s) => s.number);
	const pos = slidePosition(numbers, page);
	const slide = slides.find((s) => s.number === pos.number) ?? null;
	const ideas = map ? viewerIdeas(map.nodes, map.edges, numbers) : [];
	const marked = ideasOnPage(ideas, pos.number);
	const [typed, setTyped] = useState<string | null>(null);
	const list = useRef<HTMLDivElement>(null);
	// What stays in view sits under the app's bar, whose height changes with the window and the text size.
	const [bar, setBar] = useState(68);
	useEffect(() => {
		const rail = document.querySelector(".li-rail");
		if (!rail) return;
		const measure = () => setBar(Math.round(rail.getBoundingClientRect().height));
		measure();
		const seen = new ResizeObserver(measure);
		seen.observe(rail);
		return () => seen.disconnect();
	}, []);

	// Left and right turn the page, unless a box is being typed in or a sheet is open over the page.
	const turn = useRef({ prev: pos.prev, next: pos.next, onPage });
	turn.current = { prev: pos.prev, next: pos.next, onPage };
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
			if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
			const at = e.target as HTMLElement | null;
			if (at?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
			const to = e.key === "ArrowLeft" ? turn.current.prev : turn.current.next;
			if (to === null) return;
			e.preventDefault();
			turn.current.onPage(to);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	// The marked idea stays in view in a long list, without moving the page itself.
	const first = marked[0];
	useEffect(() => {
		const box = list.current;
		const el = first ? box?.querySelector<HTMLElement>(`[data-idea="${CSS.escape(first)}"]`) : null;
		if (!box || !el) return;
		const b = box.getBoundingClientRect();
		const r = el.getBoundingClientRect();
		if (r.top < b.top || r.bottom > b.bottom) box.scrollTop += r.top - b.top - (b.height - r.height) / 2;
	}, [first]);

	if (slides.length === 0) return <div className="li-card li-empty">{SLIDES_COPY.none}</div>;

	const go = () => {
		const to = typed === null ? null : nearestSlide(numbers, Number(typed.trim() || Number.NaN));
		setTyped(null);
		if (to !== null && to !== pos.number) onPage(to);
	};
	const word = SLIDES_COPY.word(hasPdf);

	return (
		<div className="li-viewer" style={{ "--li-viewer-top": `${bar}px` } as React.CSSProperties}>
			<nav className="li-card li-viewer-ideas" aria-label={SLIDES_COPY.ideasLabel}>
				<b className="li-eyebrow">{SLIDES_COPY.ideas}</b>
				{ideas.length === 0 ? <span className="li-small li-muted">{SLIDES_COPY.noIdeas}</span> : null}
				<div ref={list} className="li-viewer-list">
					{ideas.map((i) => {
						const on = marked.includes(i.id);
						return (
							<button key={i.id} type="button" className="li-viewer-idea" data-idea={i.id} aria-current={on ? "true" : undefined} disabled={i.first === null} onClick={() => { if (i.first !== null) onPage(i.first); }}>
								<b>{i.title}</b>
								<span className="li-small">{pagesLabel(i.pages, hasPdf)}</span>
							</button>
						);
					})}
				</div>
			</nav>
			<div className="li-viewer-main">
				<div className="li-row li-viewer-bar" role="group" aria-label={`${word} ${pos.number} ${SLIDES_COPY.of(pos.last ?? 0)}`}>
					<button type="button" className="li-btn" onClick={() => pos.prev !== null && onPage(pos.prev)} disabled={pos.prev === null}><span aria-hidden="true" style={{ display: "inline-flex", transform: "rotate(90deg)" }}><Icon.chevron /></span>{SLIDES_COPY.previous}</button>
					<label className="li-row li-viewer-goto">
						<span>{word}</span>
						<input
							className="li-input"
							inputMode="numeric"
							aria-label={SLIDES_COPY.goTo(hasPdf)}
							title={SLIDES_COPY.goTo(hasPdf)}
							value={typed ?? String(pos.number ?? "")}
							onFocus={(e) => e.target.select()}
							onChange={(e) => setTyped(e.target.value.replace(/[^0-9]/g, ""))}
							onBlur={go}
							onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); go(); } else if (e.key === "Escape") setTyped(null); }}
						/>
						<span>{SLIDES_COPY.of(pos.last ?? 0)}</span>
					</label>
					<button type="button" className="li-btn" onClick={() => pos.next !== null && onPage(pos.next)} disabled={pos.next === null}>{SLIDES_COPY.next}<span aria-hidden="true" style={{ display: "inline-flex", transform: "rotate(-90deg)" }}><Icon.chevron /></span></button>
				</div>
				<div className="li-slide" data-page={slide && hasPdf ? "true" : "false"}>
					{slide ? <SlidePage lectureId={lectureId} slide={slide} hasPdf={hasPdf} onSlide={onPage} /> : null}
				</div>
			</div>
		</div>
	);
}
