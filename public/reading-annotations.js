(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ReadingAnnotations = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  const MIN_POSITIONED_RAIL_VIEWPORT_WIDTH = 960;

  function toNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }

  function sortAnnotations(annotations) {
    return [...(annotations || [])]
      .map((annotation, index) => ({ annotation, index }))
      .sort((left, right) => {
      const startDelta =
        toNumber(left.annotation.start_offset) - toNumber(right.annotation.start_offset);
      if (startDelta !== 0) return startDelta;
      return left.index - right.index;
    })
      .map((entry) => entry.annotation);
  }

  function buildAnnotationSegments(text, annotations) {
    const content = String(text || '');
    const sorted = sortAnnotations(annotations);
    const segments = [];
    let cursor = 0;

    for (const annotation of sorted) {
      const start = toNumber(annotation.start_offset);
      const end = toNumber(annotation.end_offset);
      if (start < cursor || end < start || end > content.length) continue;
      if (cursor < start) segments.push({ text: content.slice(cursor, start), annotation: null });
      if (start < end) segments.push({ text: content.slice(start, end), annotation });
      cursor = end;
    }

    if (cursor < content.length) segments.push({ text: content.slice(cursor), annotation: null });

    return segments.filter((segment) => segment.text);
  }

  function assignAnnotationNumbers(annotations) {
    return sortAnnotations(annotations).map((annotation, index) => ({
      ...annotation,
      annotation_number: index + 1,
    }));
  }

  function distributeNumberedAnnotations(annotations) {
    return assignAnnotationNumbers(annotations).reduce((rails, annotation, index) => {
      rails[index % 2 === 0 ? 'left' : 'right'].push(annotation);
      return rails;
    }, { left: [], right: [] });
  }

  function distributeAnnotationsAcrossRails(annotations) {
    return distributeNumberedAnnotations(annotations);
  }

  function placeRailNotes(items, options = {}) {
    const gap = Math.max(0, toNumber(options.gap ?? 12));
    let lastBottom = Number.NEGATIVE_INFINITY;

    return [...(items || [])].map((item) => {
      const anchorTop = toNumber(item?.anchor_top);
      const height = Math.max(0, toNumber(item?.height));
      const top = Math.max(anchorTop, lastBottom + gap);
      lastBottom = top + height;
      return { ...item, top };
    });
  }

  function shouldUseStackedRailLayout(metrics, viewportWidth) {
    if (toNumber(viewportWidth) < MIN_POSITIONED_RAIL_VIEWPORT_WIDTH) return true;
    if (!metrics || typeof metrics !== 'object') return true;

    const noteCount = toNumber(metrics.noteCount);
    const measuredCount = toNumber(metrics.measuredCount);
    const positions = Array.isArray(metrics.positions) ? metrics.positions : [];

    if (noteCount !== measuredCount) return true;
    if (positions.length !== noteCount) return true;

    const normalizedPositions = positions.map((position) => {
      const anchorTop = Number(position?.anchor_top);
      const height = Number(position?.height);
      return { anchorTop, height };
    });

    if (normalizedPositions.some(({ anchorTop, height }) => (
      !Number.isFinite(anchorTop) || anchorTop < 0 || !Number.isFinite(height) || height <= 0
    ))) {
      return true;
    }

    const orderedPositions = [...normalizedPositions].sort((left, right) => left.anchorTop - right.anchorTop);

    for (let index = 1; index < orderedPositions.length; index += 1) {
      const previous = orderedPositions[index - 1];
      const current = orderedPositions[index];
      if (current.anchorTop < previous.anchorTop + previous.height) return true;
    }

    return false;
  }

  function hasAnnotationOverlap(annotations, range, excludeId) {
    const start = toNumber(range.start_offset);
    const end = toNumber(range.end_offset);
    const skipId = excludeId == null ? range.id : excludeId;

    return sortAnnotations(annotations).some((annotation) => {
      if (skipId != null && annotation.id === skipId) return false;
      const annotationStart = toNumber(annotation.start_offset);
      const annotationEnd = toNumber(annotation.end_offset);
      return start < annotationEnd && end > annotationStart;
    });
  }

  function getRailEmptyStateMessage(totalAnnotations, hasMaterial) {
    if (hasMaterial === false) return 'Open a saved material to view and annotate it.';
    const count = toNumber(totalAnnotations);
    if (count <= 0) return 'Select text in the reader to add your first note for this material.';
    return 'The only note for this material is showing in the opposite rail.';
  }

  function getReadingBodyText(material) {
    if (!material) return 'Choose a material to start reading.';
    return String(material.content || '');
  }

  function shouldClearLoadedMaterial(currentMaterial, deletedMaterialId) {
    if (!currentMaterial) return false;
    return toNumber(currentMaterial.id) === toNumber(deletedMaterialId);
  }

  function getReadingStateAfterMaterialDelete(currentState, deletedMaterialId) {
    if (!shouldClearLoadedMaterial(currentState?.material, deletedMaterialId)) return currentState;
    return {
      ...currentState,
      material: null,
      annotations: [],
      activeAnnotationId: null,
      editingAnnotationId: null,
      pendingSelection: null,
      noteDraft: '',
      popoverMode: null,
    };
  }

  return {
    assignAnnotationNumbers,
    buildAnnotationSegments,
    distributeAnnotationsAcrossRails,
    distributeNumberedAnnotations,
    getReadingBodyText,
    getRailEmptyStateMessage,
    getReadingStateAfterMaterialDelete,
    hasAnnotationOverlap,
    placeRailNotes,
    shouldUseStackedRailLayout,
    shouldClearLoadedMaterial,
  };
});
