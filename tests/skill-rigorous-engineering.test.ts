import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSkillsFromDir } from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";

// rigorous-engineering ships as two packages, one per language. Their READMEs promise that the two editions are
// isomorphic: same files, same structure, same code, links, and numbers. These tests hold that promise. They cannot
// tell whether two sentences mean the same; that part stays a review rule.
const EDITIONS = ["ko", "en"] as const;
type Edition = (typeof EDITIONS)[number];

const SKILLS = ["architect", "blast-radius", "bug-fix", "engineering-principles", "perf", "refactor"];

const packagesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "packages");
const packageDir = (edition: Edition) => join(packagesDir, `skill-rigorous-engineering-${edition}`);
const read = (edition: Edition, file: string) => readFileSync(join(packageDir(edition), file), "utf8");

/** Every Markdown file an edition ships, as POSIX paths relative to the package directory. */
function markdownFiles(edition: Edition): string[] {
	const found: string[] = ["README.md"];
	const walk = (directory: string) => {
		for (const entry of readdirSync(join(packageDir(edition), directory), { withFileTypes: true })) {
			const path = posix.join(directory, entry.name);
			if (entry.isDirectory()) walk(path);
			else if (entry.name.endsWith(".md")) found.push(path);
		}
	};
	walk("skills");
	return found.sort();
}

interface Document {
	/** Block structure in reading order: headings, paragraphs, list items, table rows, and code fences. */
	outline: string[];
	/** Inline code spans and the command word of every shell line, sorted. */
	code: string[];
	/** Link targets in reading order. */
	links: string[];
	/** Every number in the prose, sorted. */
	numbers: string[];
	/** Frontmatter keys in order, plus the skill name, which must not be translated. */
	frontmatter: string[];
}

const FENCE = /^(\s*)```(\S*)/;
const LIST_ITEM = /^(\s*)(?:[-*]|(\d+)\.)\s/;
const HEADING = /^(#{1,6})\s/;
const TABLE_ROW = /^\s*\|/;
const INLINE_CODE = /`([^`\n]+)`/g;
const LINK = /\]\(([^)\s]+)\)|<(https?:[^>\s]+)>/g;
const NUMBER = /\d+(?:[.,]\d+)*/g;

function parse(source: string): Document {
	const document: Document = { outline: [], code: [], links: [], numbers: [], frontmatter: [] };
	const lines = source.split("\n");
	let index = 0;
	if (lines[0] === "---") {
		for (index = 1; index < lines.length && lines[index] !== "---"; index++) {
			const [key, ...rest] = lines[index].split(":");
			document.frontmatter.push(key === "name" ? `name=${rest.join(":").trim()}` : key);
		}
		index++;
	}

	let fence: { language: string; lines: number } | undefined;
	let inParagraph = false;
	for (; index < lines.length; index++) {
		const line = lines[index];
		const fenceMatch = FENCE.exec(line);
		if (fenceMatch) {
			if (fence) {
				document.outline.push(`code:${fence.language}:${fence.lines}`);
				fence = undefined;
			} else {
				fence = { language: fenceMatch[2], lines: 0 };
			}
			inParagraph = false;
			continue;
		}
		if (fence) {
			fence.lines++;
			// Shell lines must run the same command in both editions; their comments and placeholders are prose.
			if (fence.language === "bash") document.code.push(`$ ${line.trim().split(/\s+/)[0]}`);
			continue;
		}
		if (line.trim() === "") {
			inParagraph = false;
			continue;
		}

		const indent = line.length - line.trimStart().length;
		const heading = HEADING.exec(line);
		const listItem = LIST_ITEM.exec(line);
		if (heading) document.outline.push(`h${heading[1].length}`);
		else if (TABLE_ROW.test(line)) document.outline.push(`row:${line.split("|").length - 2}`);
		else if (listItem) document.outline.push(`${listItem[2] ? "ol" : "ul"}:${indent}`);
		else if (!inParagraph) document.outline.push(`p:${indent}`);
		inParagraph = !heading && !TABLE_ROW.test(line);

		for (const match of line.matchAll(INLINE_CODE)) document.code.push(match[1]);
		for (const match of line.matchAll(LINK)) document.links.push(match[1] ?? match[2]);
		const prose = line.replace(INLINE_CODE, "").replace(LINK, "").replace(LIST_ITEM, "$1");
		for (const match of prose.matchAll(NUMBER)) document.numbers.push(match[0].replaceAll(",", ""));
	}
	document.code.sort();
	document.numbers.sort();
	return document;
}

/** Local Markdown files a file links to, as paths relative to the package directory. */
function localLinks(edition: Edition, file: string): string[] {
	return parse(read(edition, file))
		.links.filter((target) => !/^[a-z][a-z0-9+.-]*:/i.test(target) && target.split("#")[0].endsWith(".md"))
		.map((target) => posix.join(posix.dirname(file), target.split("#")[0]));
}

describe.each(EDITIONS)("rigorous-engineering %s edition", (edition) => {
	it("declares every skill directory in package.json", () => {
		const pkg = JSON.parse(read(edition, "package.json")) as { pi: { skills: string[] } };
		expect([...pkg.pi.skills].sort()).toEqual(SKILLS.map((skill) => `./skills/${skill}`));
		expect(readdirSync(join(packageDir(edition), "skills")).sort()).toEqual(SKILLS);
	});

	it("loads in Pi as six skills without a diagnostic", () => {
		const loaded = loadSkillsFromDir({ dir: join(packageDir(edition), "skills"), source: "test" });
		expect(loaded.diagnostics).toEqual([]);
		expect(loaded.skills.map((skill) => skill.name).sort()).toEqual(SKILLS);
		expect(loaded.skills.filter((skill) => skill.disableModelInvocation)).toEqual([]);
	});

	it("links only to files it ships", () => {
		const missing = markdownFiles(edition).flatMap((file) =>
			localLinks(edition, file)
				.filter((target) => !existsSync(join(packageDir(edition), target)))
				.map((target) => `${file} -> ${target}`),
		);
		expect(missing).toEqual([]);
	});

	it.each(SKILLS)("reaches every file of %s from its SKILL.md", (skill) => {
		const entry = `skills/${skill}/SKILL.md`;
		const reached = new Set([entry]);
		const pending = [entry];
		for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
			for (const target of localLinks(edition, file)) {
				if (reached.has(target) || !existsSync(join(packageDir(edition), target))) continue;
				reached.add(target);
				pending.push(target);
			}
		}
		const shipped = markdownFiles(edition).filter((file) => file.startsWith(`skills/${skill}/`));
		expect(shipped.filter((file) => !reached.has(file))).toEqual([]);
	});

	it("indexes each of the 24 principles once", () => {
		const indexed = localLinks(edition, "skills/engineering-principles/SKILL.md").filter(
			(target) => !target.endsWith("/setup.md"),
		);
		expect(indexed).toHaveLength(24);
		expect(new Set(indexed).size).toBe(24);
	});
});

describe("rigorous-engineering editions are isomorphic", () => {
	it("ship the same files", () => {
		expect(markdownFiles("en")).toEqual(markdownFiles("ko"));
	});

	it("publish under the same version", () => {
		const version = (edition: Edition) => (JSON.parse(read(edition, "package.json")) as { version: string }).version;
		expect(version("en")).toBe(version("ko"));
	});

	describe.each(markdownFiles("ko"))("%s", (file) => {
		const ko = parse(read("ko", file));
		const en = existsSync(join(packageDir("en"), file)) ? parse(read("en", file)) : undefined;

		it("has the same block structure", () => {
			expect(en?.outline).toEqual(ko.outline);
		});

		// The README of each edition names itself and points at the other edition, and a placeholder such as
		// <request> is prose that each edition writes in its own language.
		const neutral = (values: string[] | undefined) =>
			values
				?.map((value) =>
					value.replace(/rigorous-engineering-(?:ko|en)\b/, "rigorous-engineering-*").replace(/<[^>]+>/g, "<>"),
				)
				.sort();

		it("names the same code, commands, and files", () => {
			expect(neutral(en?.code)).toEqual(neutral(ko.code));
		});

		it("links to the same targets", () => {
			expect(neutral(en?.links)).toEqual(neutral(ko.links));
		});

		it("states the same numbers", () => {
			expect(en?.numbers).toEqual(ko.numbers);
		});

		it("keeps the same frontmatter fields and skill name", () => {
			expect(en?.frontmatter).toEqual(ko.frontmatter);
		});
	});
});
