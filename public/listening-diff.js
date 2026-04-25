(function (global) {
  const STOPWORDS = new Set([
    'a',
    'an',
    'the',
    'of',
    'to',
    'for',
    'and',
    'or',
    'but',
    'in',
    'on',
    'at',
    'by',
    'with',
    'from',
  ]);

  function tokenize(text) {
    return String(text || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((raw) => ({ raw, normalized: normalizeToken(raw) }));
  }

  function normalizeToken(token) {
    return String(token || '')
      .toLowerCase()
      .replace(/[’']/g, '')
      .replace(/[^a-z0-9]/g, '');
  }

  function charDistance(a, b) {
    const rows = a.length + 1;
    const cols = b.length + 1;
    const dp = Array.from({ length: rows }, (_, i) =>
      Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
    );

    for (let i = 1; i < rows; i += 1) {
      for (let j = 1; j < cols; j += 1) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + cost
        );
      }
    }

    return dp[rows - 1][cols - 1];
  }

  function replacementCost(left, right) {
    if (left.normalized === right.normalized) {
      return 0;
    }

    if (!left.normalized || !right.normalized) {
      return 1.4;
    }

    const distance = charDistance(left.normalized, right.normalized);
    const longest = Math.max(left.normalized.length, right.normalized.length, 1);

    if (distance <= 1) {
      return 0.7;
    }

    if (distance / longest <= 0.34) {
      return 0.95;
    }

    return 1.4;
  }

  function alignTokens(mine, original, options = {}) {
    const preferSplitOnTie = options.preferSplitOnTie === true;
    const rows = mine.length + 1;
    const cols = original.length + 1;
    const dp = Array.from({ length: rows }, (_, i) =>
      Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
    );

    for (let i = 1; i < rows; i += 1) {
      for (let j = 1; j < cols; j += 1) {
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + replacementCost(mine[i - 1], original[j - 1])
        );
      }
    }

    const operations = [];
    let i = mine.length;
    let j = original.length;

    while (i > 0 || j > 0) {
      if (
        i > 0 &&
        j > 0 &&
        dp[i][j] === dp[i - 1][j - 1] &&
        mine[i - 1].normalized === original[j - 1].normalized
      ) {
        operations.push({ type: 'equal', mine: mine[i - 1].raw, original: original[j - 1].raw });
        i -= 1;
        j -= 1;
        continue;
      }

      if (preferSplitOnTie) {
        if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
          operations.push({ type: 'delete', mine: mine[i - 1].raw, original: '' });
          i -= 1;
          continue;
        }

        if (j > 0 && dp[i][j] === dp[i][j - 1] + 1) {
          operations.push({ type: 'insert', mine: '', original: original[j - 1].raw });
          j -= 1;
          continue;
        }
      }

      if (
        i > 0 &&
        j > 0 &&
        dp[i][j] === dp[i - 1][j - 1] + replacementCost(mine[i - 1], original[j - 1])
      ) {
        operations.push({ type: 'replace', mine: mine[i - 1].raw, original: original[j - 1].raw });
        i -= 1;
        j -= 1;
        continue;
      }

      if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
        operations.push({ type: 'delete', mine: mine[i - 1].raw, original: '' });
        i -= 1;
        continue;
      }

      operations.push({ type: 'insert', mine: '', original: original[j - 1].raw });
      j -= 1;
    }

    return operations.reverse();
  }

  function joinTokens(tokens) {
    return tokens.filter(Boolean).join(' ');
  }

  function groupOperations(operations) {
    const segments = [];

    for (const operation of operations) {
      if (operation.type === 'equal') {
        const previous = segments[segments.length - 1];
        if (previous && previous.type === 'equal') {
          previous.tokens.push(operation.original);
        } else {
          segments.push({ type: 'equal', tokens: [operation.original] });
        }
        continue;
      }

      const previous = segments[segments.length - 1];
      if (previous && previous.type === 'change') {
        if (operation.mine) {
          previous.mine.push(operation.mine);
        }
        if (operation.original) {
          previous.original.push(operation.original);
        }
      } else {
        segments.push({
          type: 'change',
          mine: operation.mine ? [operation.mine] : [],
          original: operation.original ? [operation.original] : [],
        });
      }
    }

    return segments;
  }

  function canBridgeEqual(segment) {
    if (!segment || segment.type !== 'equal' || segment.tokens.length !== 1) {
      return false;
    }

    return STOPWORDS.has(normalizeToken(segment.tokens[0]));
  }

  function mergeBridgeSegments(segments) {
    const merged = [];

    for (let index = 0; index < segments.length; index += 1) {
      const current = segments[index];
      const previous = merged[merged.length - 1];
      const next = segments[index + 1];

      if (previous && previous.type === 'change' && canBridgeEqual(current) && next?.type === 'change') {
        previous.mine.push(...current.tokens);
        previous.original.push(...current.tokens);
        previous.mine.push(...next.mine);
        previous.original.push(...next.original);
        index += 1;
        continue;
      }

      if (current.type === 'change' && previous?.type === 'change') {
        previous.mine.push(...current.mine);
        previous.original.push(...current.original);
        continue;
      }

      merged.push(current.type === 'equal'
        ? { type: 'equal', tokens: [...current.tokens] }
        : { type: 'change', mine: [...current.mine], original: [...current.original] });
    }

    return merged;
  }

  function isTitleToken(token) {
    return /^[A-Z][a-z]+(?:'[a-z]+)?[.,:;!?]*$/.test(token);
  }

  function isAbbreviationToken(token) {
    return /^(?:[A-Z]\.){1,}[A-Za-z.]*$/.test(token) || /^(Bros|Co|Inc|Corp|Ltd)\.?$/i.test(token);
  }

  function looksNamedToken(token) {
    return isTitleToken(token) || isAbbreviationToken(token);
  }

  function tokensLookNamed(text) {
    const tokens = String(text || '').split(/\s+/).filter(Boolean);
    if (!tokens.length) {
      return false;
    }

    return tokens.some(looksNamedToken);
  }

  function classifyChange(mine, original) {
    if (mine && !original) {
      return 'extra';
    }

    if (!mine && original) {
      return 'missing';
    }

    const mineNormalized = normalizeToken(mine);
    const originalNormalized = normalizeToken(original);
    const distance = charDistance(mineNormalized, originalNormalized);
    const longest = Math.max(mineNormalized.length, originalNormalized.length, 1);

    if (distance <= 2 || distance / longest <= 0.25) {
      return 'spelling';
    }

    return 'misheard';
  }

  function finalizeSegments(segments) {
    return segments.flatMap((segment) => {
      if (segment.type === 'equal') {
        return [{ type: 'equal', text: joinTokens(segment.tokens), namedFragmentId: null }];
      }

      const mine = joinTokens(segment.mine);
      const original = joinTokens(segment.original);
      const refined = refineChangeSegment(mine, original);

      if (refined) {
        return refined;
      }

      return [{
        type: 'change',
        kind: classifyChange(mine, original),
        mine,
        original,
        namedFragmentId: null,
      }];
    });
  }

  function buildLocalSegments(operations) {
    const segments = [];

    for (const operation of operations) {
      if (operation.type === 'equal') {
        const previous = segments[segments.length - 1];
        if (previous?.type === 'equal') {
          previous.tokens.push(operation.original);
        } else {
          segments.push({ type: 'equal', tokens: [operation.original] });
        }
        continue;
      }

      const previous = segments[segments.length - 1];
      if (previous?.type === 'change') {
        if (operation.mine) {
          previous.mine.push(operation.mine);
        }
        if (operation.original) {
          previous.original.push(operation.original);
        }
      } else {
        segments.push({
          type: 'change',
          mine: operation.mine ? [operation.mine] : [],
          original: operation.original ? [operation.original] : [],
        });
      }
    }

    return segments;
  }

  function refineChangeSegment(mine, original) {
    const mineTokens = tokenize(mine);
    const originalTokens = tokenize(original);

    if (!mineTokens.length || !originalTokens.length || mineTokens.length + originalTokens.length < 3) {
      return null;
    }

    const heuristicSplit = splitEdgeStopwordDifference(mineTokens, originalTokens);
    if (heuristicSplit) {
      return heuristicSplit;
    }

    const operations = alignTokens(mineTokens, originalTokens, { preferSplitOnTie: true });
    const segments = buildLocalSegments(operations);

    if (segments.length <= 1) {
      return null;
    }

    const equalSegments = segments.filter((segment) => segment.type === 'equal');
    if (
      equalSegments.length > 0 &&
      equalSegments.every(
        (segment) => segment.tokens.length === 1 && STOPWORDS.has(normalizeToken(segment.tokens[0]))
      )
    ) {
      return null;
    }

    return segments.map((segment) => {
      if (segment.type === 'equal') {
        return { type: 'equal', text: joinTokens(segment.tokens), namedFragmentId: null };
      }

      const segmentMine = joinTokens(segment.mine);
      const segmentOriginal = joinTokens(segment.original);

      return {
        type: 'change',
        kind: classifyChange(segmentMine, segmentOriginal),
        mine: segmentMine,
        original: segmentOriginal,
        namedFragmentId: null,
      };
    });
  }

  function splitEdgeStopwordDifference(mineTokens, originalTokens) {
    if (mineTokens.length === originalTokens.length + 1) {
      const firstMine = normalizeToken(mineTokens[0].raw);
      const lastMine = normalizeToken(mineTokens[mineTokens.length - 1].raw);

      if (STOPWORDS.has(firstMine)) {
        return [
          { type: 'change', kind: 'extra', mine: mineTokens[0].raw, original: '', namedFragmentId: null },
          ...finalizeSegments([
            {
              type: 'change',
              mine: mineTokens.slice(1).map((token) => token.raw),
              original: originalTokens.map((token) => token.raw),
            },
          ]),
        ];
      }

      if (STOPWORDS.has(lastMine)) {
        return [
          ...finalizeSegments([
            {
              type: 'change',
              mine: mineTokens.slice(0, -1).map((token) => token.raw),
              original: originalTokens.map((token) => token.raw),
            },
          ]),
          { type: 'change', kind: 'extra', mine: mineTokens[mineTokens.length - 1].raw, original: '', namedFragmentId: null },
        ];
      }
    }

    if (originalTokens.length === mineTokens.length + 1) {
      const firstOriginal = normalizeToken(originalTokens[0].raw);
      const lastOriginal = normalizeToken(originalTokens[originalTokens.length - 1].raw);

      if (STOPWORDS.has(firstOriginal)) {
        return [
          { type: 'change', kind: 'missing', mine: '', original: originalTokens[0].raw, namedFragmentId: null },
          ...finalizeSegments([
            {
              type: 'change',
              mine: mineTokens.map((token) => token.raw),
              original: originalTokens.slice(1).map((token) => token.raw),
            },
          ]),
        ];
      }

      if (STOPWORDS.has(lastOriginal)) {
        return [
          ...finalizeSegments([
            {
              type: 'change',
              mine: mineTokens.map((token) => token.raw),
              original: originalTokens.slice(0, -1).map((token) => token.raw),
            },
          ]),
          { type: 'change', kind: 'missing', mine: '', original: originalTokens[originalTokens.length - 1].raw, namedFragmentId: null },
        ];
      }
    }

    return null;
  }

  function markNamedFragments(lines) {
    let groupId = 0;

    for (const line of lines) {
      for (let index = 0; index < line.segments.length; index += 1) {
        const current = line.segments[index];

        if (current.type !== 'change' || current.namedFragmentId) {
          continue;
        }

        const currentLooksNamed = tokensLookNamed(current.mine) || tokensLookNamed(current.original);
        const previous = line.segments[index - 1];
        const previousLooksNamed = previous?.type === 'equal' && tokensLookNamed(previous.text);

        if (!currentLooksNamed && !previousLooksNamed) {
          continue;
        }

        groupId += 1;

        if (previousLooksNamed) {
          previous.namedFragmentId = `named-${groupId}`;
        }

        current.namedFragmentId = `named-${groupId}`;

        const next = line.segments[index + 1];
        if (next?.type === 'equal' && tokensLookNamed(next.text)) {
          next.namedFragmentId = `named-${groupId}`;
        }
      }
    }

    return lines;
  }

  function buildCorrectionModel(mineText, originalText) {
    const mineTokens = tokenize(mineText);
    const originalTokens = tokenize(originalText);
    const operations = alignTokens(mineTokens, originalTokens);
    const grouped = groupOperations(operations);
    const bridged = mergeBridgeSegments(grouped);
    const lines = [{ segments: finalizeSegments(bridged) }];

    return {
      mineText,
      originalText,
      lines: markNamedFragments(lines),
    };
  }

  function buildCorrectionLines(mineText, originalText) {
    const model = buildCorrectionModel(mineText, originalText);

    return model.lines.map((line) => ({
      segments: line.segments.map((segment) =>
        segment.type === 'equal'
          ? { type: 'equal', text: segment.text }
          : { type: 'replace', mine: segment.mine, original: segment.original }
      ),
    }));
  }

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderManualChange(segment) {
    const removed = segment.mine
      ? `<span class="diff-removed">${escapeHtml(segment.mine)}</span>`
      : '';
    const added = segment.original
      ? `<span class="diff-added">${escapeHtml(segment.original)}</span>`
      : '';

    if (segment.kind === 'extra') {
      return `<span class="diff-change diff-change-extra">${removed}</span>`;
    }

    if (segment.kind === 'missing') {
      return `<span class="diff-change diff-change-missing">${added}</span>`;
    }

    return `<span class="diff-change diff-change-${segment.kind}">${removed}${removed && added ? ' ' : ''}${added}</span>`;
  }

  function renderDetailedChange(segment) {
    const removed = segment.mine
      ? `<span class="diff-removed">${escapeHtml(segment.mine)}</span>`
      : '<span class="diff-empty">∅</span>';
    const added = segment.original
      ? `<span class="diff-added">${escapeHtml(segment.original)}</span>`
      : '<span class="diff-empty">∅</span>';

    return `<span class="diff-pair diff-change diff-change-${segment.kind}"><span class="diff-kind">${segment.kind}</span>${removed} <span class="diff-arrow">→</span> ${added}</span>`;
  }

  function renderSegments(segments, mode) {
    let html = '';

    for (const segment of segments) {
      if (segment.type === 'equal') {
        html += `${escapeHtml(segment.text)} `;
        continue;
      }

      html += `${mode === 'detailed' ? renderDetailedChange(segment) : renderManualChange(segment)} `;
    }

    return html;
  }

  function renderCorrectionHtml(mineText, originalText, options = {}) {
    const mode = options.mode === 'detailed' ? 'detailed' : 'manual';
    const model = buildCorrectionModel(mineText, originalText);
    const outputClass = mode === 'detailed' ? 'diff-output diff-output-detailed' : 'diff-output diff-output-manual';
    const body = model.lines
      .map((line) => `<div class="diff-line">${renderSegments(line.segments, mode)}</div>`)
      .join('');

    return `<div class="card"><div class="card-label">Comparison result</div><div class="${outputClass}">${body}</div></div>`;
  }

  const api = {
    buildCorrectionLines,
    buildCorrectionModel,
    renderCorrectionHtml,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  global.ListeningDiff = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
