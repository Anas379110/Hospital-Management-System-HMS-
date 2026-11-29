import * as ts from 'typescript';

/** Review tripwire only. This is neither a security boundary nor data-flow analysis. */
export function advisoryFeatureMarkers(source: string, filename = 'candidate.ts'): string[] {
  const tree = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const markers = new Set<string>();
  const identifiers = /^(Sse|SseStream|EventSource|StreamableFile|MessageEvent|FileTypeValidator|ParseFilePipe|ParseFilePipeBuilder|UploadedFile|UploadedFiles|FileInterceptor|FilesInterceptor|FileFieldsInterceptor|AnyFilesInterceptor|NoFilesInterceptor|MulterModule|fileTypeFromBuffer|fileTypeFromBlob|fileTypeFromFile|fileTypeFromStream|fileTypeStream|FileTypeParser)$/;
  function visit(node: ts.Node) {
    if (ts.isIdentifier(node) && identifiers.test(node.text)) markers.add(`identifier:${node.text}`);
    if (ts.isStringLiteralLike(node)) {
      const text = node.text.toLowerCase();
      if (/^file-type(?:\/|$)/.test(text)) markers.add('module:file-type');
      if (/^multer(?:\/|$)/.test(text)) markers.add('module:multer');
      if (text.includes('text/event-stream')) markers.add('content-type:text/event-stream');
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return [...markers].sort();
}
