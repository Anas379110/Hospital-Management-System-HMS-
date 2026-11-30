import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';
import { advisoryFeatureMarkers } from '../helpers/advisory-feature-markers';

function sourceFiles(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap(entry => {
    const file = join(root, entry.name);
    return entry.isDirectory() ? sourceFiles(file) : /\.(?:[cm]?[jt]sx?)$/.test(file) ? [file] : [];
  });
}

describe('dependency advisory future-feature review tripwire', () => {
  it('requires a fresh reachability review before detectable SSE or file detection is introduced', () => {
    const root = join(__dirname, '../../src');
    const files = sourceFiles(root);
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter(file => file.endsWith('.controller.ts')).length).toBeGreaterThan(0);
    const hits = files.flatMap(file => advisoryFeatureMarkers(readFileSync(file, 'utf8'), file)
      .map(marker => `${relative(root, file)}: ${marker}`));
    // Do not suppress or allowlist a hit just to make CI green. Review the paths,
    // resolved versions and current advisories, then update the dated record.
    if (hits.length) throw new Error(`Reopen advisory triage before merging; activation markers require review, not proof of a vulnerability:\n${hits.join('\n')}`);
    expect(hits).toEqual([]);
  });

  it('requires renewed context when installed dependency versions change', () => {
    const root = join(__dirname, '../..');
    const expected: Record<string, string> = { '@nestjs/core': '11.2.12', '@nestjs/common': '11.2.12', 'file-type': '21.3.4' };
    for (const [name, version] of Object.entries(expected)) {
      const installed = JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')) as { version: string };
      if (installed.version !== version) throw new Error(`Reopen advisory triage before merging: ${name} changed from reviewed ${version} to ${installed.version}. This is context drift, not proof of vulnerability.`);
    }
  });

  it.each([
    ['stream wrapper', 'new StreamableFile(buffer);'],
    ['event type', 'const event: MessageEvent = data;'],
    ['plural interceptor', 'FilesInterceptor("files");'],
    ['no-files interceptor', 'NoFilesInterceptor();'],
    ['aliased decorator', 'import { Sse as Stream } from "@nestjs/common"; @Stream() class X {}'],
    ['namespace decorator', 'import * as N from "@nestjs/common"; N.Sse();'],
    ['renamed require', 'const { FileTypeValidator: Validator } = require("@nestjs/common");'],
    ['namespace bracket', 'N["text/event-stream"];'],
    ['dynamic import', 'await import("file-type");'],
    ['module subpath', 'require("file-type/core");'],
    ['file parser alias', 'import { FileTypeParser as Parser } from "file-type";'],
    ['buffer detector', 'detector.fileTypeFromBuffer(bytes);'],
    ['blob detector', 'detector.fileTypeFromBlob(blob);'],
    ['file detector', 'detector.fileTypeFromFile(path);'],
    ['stream detector', 'detector.fileTypeFromStream(stream);'],
    ['interceptor', 'FileInterceptor("file");'],
    ['multiple files', 'AnyFilesInterceptor();'],
    ['field files', 'FileFieldsInterceptor([]);'],
    ['multer middleware', 'import uploader from "multer";'],
    ['multer module', 'MulterModule.register({});'],
    ['raw SSE header', 'res.setHeader("Content-Type", "text/event-stream; charset=utf-8");'],
  ])('detects synthetic %s without executing fixture', (_name, source) => {
    expect(advisoryFeatureMarkers(source).length).toBeGreaterThan(0);
  });

  it('does not classify ordinary JSON data or comments as executable activation markers', () => {
    expect(advisoryFeatureMarkers('// Sse FileTypeValidator\nconst report = { type: "patient", id: "abc", data: "file-type-example" };')).toEqual([]);
  });

  it('explicitly demonstrates a computed-name blind spot, not a universal reachability claim', () => {
    expect(advisoryFeatureMarkers('const key = ["S", "se"].join(""); N[key]();')).toEqual([]);
  });
});
