import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Keeps the documents honest about the repository (docs/README.md). Checks structure only: whether
 * the prose is still true has to be read. New files count before they are committed.
 */
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\0')
  .filter((f) => f && existsSync(f));
const docs = files.filter((f) => f.endsWith('.md'));
const read = (f: string) => readFileSync(f, 'utf8');
/** code blocks hold templates and sketches, not references */
const prose = (f: string) => read(f).replace(/^```[\s\S]*?^```/gm, '');

/** relative links, as repository paths; examples in inline code are not links */
const linksOf = (f: string) =>
  [...prose(f).replace(/`[^`\n]*`/g, '').matchAll(/\]\(([^)\s]+)\)/g)]
    .map((m) => m[1])
    .filter((l) => !/^(https?:|mailto:|#)/.test(l))
    .map((l) => normalize(join(dirname(f), decodeURIComponent(l.split('#')[0]))));

describe('documents', () => {
  it('link only to files that exist', () => {
    const broken = docs.flatMap((f) => linksOf(f).filter((l) => !existsSync(l)).map((l) => `${f} -> ${l}`));
    expect(broken).toEqual([]);
  });

  it('name only repository files that exist', () => {
    // Decisions are never rewritten, so they may name files that are gone. docs/reference/ is local only.
    const path = /(?<![\w/.-])(?:src|tools|test|public|docs)\/[\w./-]*\.(?:ts|tsx|css|py|md|html|json|txt|webp|mp3|woff2)\b/g;
    const sources = files.filter((f) => /^(src|tools|test|public)\/.*\.(ts|tsx|css|py|txt)$/.test(f) && f !== 'test/docs.test.ts');
    const missing = [
      ...docs.filter((f) => !f.startsWith('docs/decisions/')).flatMap((f) => [...prose(f).matchAll(path)].map((m) => [f, m[0]])),
      ...sources.flatMap((f) => [...read(f).matchAll(path)].filter((m) => m[0].startsWith('docs/')).map((m) => [f, m[0]])),
    ].filter(([, p]) => !p.startsWith('docs/reference/') && !existsSync(p));
    expect(missing.map(([f, p]) => `${f} -> ${p}`)).toEqual([]);
  });

  it('are all listed in an index', () => {
    const seen = new Set<string>();
    // only indexes count: a link from some other document does not put a file on the map
    for (const index of ['docs/README.md', 'docs/decisions/README.md']) {
      seen.add(index);
      for (const l of linksOf(index)) seen.add(l);
    }
    expect(docs.filter((f) => f.startsWith('docs/') && !seen.has(f))).toEqual([]);
  });

  it('stay in the folders for their kind', () => {
    const stray = files.filter((f) => f.startsWith('docs/') && f !== 'docs/README.md' && !/^docs\/(specs|plans|decisions|research)\/[a-z0-9-]+\.md$/.test(f) && f !== 'docs/decisions/README.md');
    expect(stray).toEqual([]);
  });

  it('keep the agent instructions short and in one place', () => {
    expect(read('CLAUDE.md').trim()).toBe('@AGENTS.md');
    expect(read('AGENTS.md').split('\n').length).toBeLessThanOrEqual(150);
    // nested ones are not loaded reliably by both Claude and Codex
    expect(files.filter((f) => /(^|\/)(AGENTS|CLAUDE)(\.override)?\.md$/.test(f)).sort()).toEqual(['AGENTS.md', 'CLAUDE.md']);
  });

  it('record decisions in one form', () => {
    const decisions = docs.filter((f) => /^docs\/decisions\/\d{4}-/.test(f)).sort();
    decisions.forEach((f, i) => {
      const no = String(i + 1).padStart(4, '0');
      expect(f).toContain(`/${no}-`);
      const text = read(f);
      expect(text.startsWith(`# ${no}. `), f).toBe(true);
      expect(text, f).toMatch(/^- 状態：(採用|置換（→ \[\d{4}\]\(\d{4}-[a-z0-9-]+\.md\)）)$/m);
      expect(text, f).toMatch(/^- 日付：\d{4}-\d{2}-\d{2}/m);
      for (const h of ['背景', '決定', '却下した案', '影響']) expect(text, f).toContain(`\n## ${h}\n`);
    });
  });

  it('hold no local paths', () => {
    expect(docs.filter((f) => /\/(Users|home)\/[a-z]/.test(read(f)))).toEqual([]);
  });
});
