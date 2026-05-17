(function (root) {
  function toNumber(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function isTextChangingRevision(revision) {
    return ['replace', 'delete', 'insert'].includes(revision?.revision_type);
  }

  function sortWritingRevisions(revisions) {
    return [...(revisions || [])]
      .map((revision, index) => ({ revision, index }))
      .sort((left, right) => {
        const startDelta = toNumber(left.revision.start_offset) - toNumber(right.revision.start_offset);
        if (startDelta !== 0) return startDelta;
        const endDelta = toNumber(left.revision.end_offset) - toNumber(right.revision.end_offset);
        if (endDelta !== 0) return endDelta;
        return left.index - right.index;
      })
      .map((entry) => entry.revision);
  }

  function assignWritingCommentNumbers(revisions) {
    return sortWritingRevisions(revisions)
      .filter((revision) => revision?.revision_type === 'comment')
      .map((revision, index) => ({
        ...revision,
        annotation_number: index + 1,
      }));
  }

  function hasRevisionNote(revision) {
    return String(revision?.note || '').trim().length > 0;
  }

  function assignWritingNoteNumbers(revisions) {
    return sortWritingRevisions(revisions)
      .filter((revision) => revision?.revision_type === 'comment' || hasRevisionNote(revision))
      .map((revision, index) => ({
        ...revision,
        annotation_number: index + 1,
      }));
  }

  function distributeWritingCommentsAcrossRails(revisions) {
    return assignWritingCommentNumbers(revisions).reduce((rails, revision, index) => {
      rails[index % 2 === 0 ? 'left' : 'right'].push(revision);
      return rails;
    }, { left: [], right: [] });
  }

  function distributeWritingRevisionNotesAcrossRails(revisions) {
    return assignWritingNoteNumbers(revisions).reduce((rails, revision, index) => {
      rails[index % 2 === 0 ? 'left' : 'right'].push(revision);
      return rails;
    }, { left: [], right: [] });
  }

  function hasTextChangingRevisionOverlap(revisions, range, excludeId) {
    if (!isTextChangingRevision(range)) return false;
    const start = toNumber(range.start_offset);
    const end = toNumber(range.end_offset);
    const skipId = excludeId == null ? null : Number(excludeId);

    return (revisions || []).some((revision) => {
      if (!isTextChangingRevision(revision)) return false;
      if (skipId != null && Number(revision.id) === skipId) return false;
      const revisionStart = toNumber(revision.start_offset);
      const revisionEnd = toNumber(revision.end_offset);

      if (start === end || revisionStart === revisionEnd) {
        return start === revisionStart;
      }

      return start < revisionEnd && end > revisionStart;
    });
  }

  function addTextSegment(segments, text) {
    if (!text) return;
    const previous = segments[segments.length - 1];
    if (previous?.type === 'text') {
      previous.text += text;
      return;
    }
    segments.push({ type: 'text', text });
  }

  function buildWritingRevisionSegments(essay, revisions) {
    const content = String(essay || '');
    const commentsById = new Map(assignWritingNoteNumbers(revisions).map((revision) => [revision.id, revision]));
    const sorted = sortWritingRevisions(revisions).map((revision) => (
      commentsById.has(revision.id) ? commentsById.get(revision.id) : revision
    ));
    const segments = [];
    let cursor = 0;

    for (const revision of sorted) {
      const type = revision?.revision_type;
      const start = Math.max(0, Math.min(content.length, toNumber(revision.start_offset)));
      const end = Math.max(start, Math.min(content.length, toNumber(revision.end_offset)));

      if (type === 'insert') {
        if (cursor < start) {
          addTextSegment(segments, content.slice(cursor, start));
          cursor = start;
        }
        segments.push({
          type: 'insert',
          text: String(revision.replacement_text || ''),
          revision,
        });
        continue;
      }

      if (start < cursor) continue;
      if (cursor < start) addTextSegment(segments, content.slice(cursor, start));

      if (type === 'replace') {
        segments.push({ type: 'delete', text: content.slice(start, end), revision });
        segments.push({ type: 'insert', text: String(revision.replacement_text || ''), revision });
      } else if (type === 'delete') {
        segments.push({ type: 'delete', text: content.slice(start, end), revision });
      } else if (type === 'comment') {
        segments.push({ type: 'comment', text: content.slice(start, end), revision });
      } else {
        addTextSegment(segments, content.slice(start, end));
      }

      cursor = end;
    }

    if (cursor < content.length) addTextSegment(segments, content.slice(cursor));
    return segments;
  }

  const api = {
    assignWritingCommentNumbers,
    assignWritingNoteNumbers,
    buildWritingRevisionSegments,
    distributeWritingCommentsAcrossRails,
    distributeWritingRevisionNotesAcrossRails,
    hasTextChangingRevisionOverlap,
    hasRevisionNote,
    isTextChangingRevision,
    sortWritingRevisions,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WritingRevisions = api;
})(typeof window !== 'undefined' ? window : globalThis);
