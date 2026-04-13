export type DiffToken = {
  text: string;
  type: "same" | "added" | "removed";
};

function tokenize(text: string): string[] {
  return text.match(/\S+|\s+/g) || [];
}

export function diffWords(oldText: string, newText: string): DiffToken[] {
  const oldTokens = tokenize(oldText);
  const newTokens = tokenize(newText);

  const m = oldTokens.length;
  const n = newTokens.length;

  // For very large texts, fall back to line diff
  if (m * n > 500_000) {
    return diffLines(oldText, newText);
  }

  // LCS dynamic programming
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array(n + 1).fill(0)
  );

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (oldTokens[i - 1] === newTokens[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Backtrack — use push + reverse to avoid O(n²) from unshift
  const result: DiffToken[] = [];
  let i = m;
  let j = n;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldTokens[i - 1] === newTokens[j - 1]) {
      result.push({ text: oldTokens[i - 1], type: "same" });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      result.push({ text: newTokens[j - 1], type: "added" });
      j--;
    } else {
      result.push({ text: oldTokens[i - 1], type: "removed" });
      i--;
    }
  }

  result.reverse();
  return mergeAdjacentTokens(result);
}

function diffLines(oldText: string, newText: string): DiffToken[] {
  const oldLines = oldText.split("\n");
  const newLines = newText.split("\n");
  const result: DiffToken[] = [];

  const maxLen = Math.max(oldLines.length, newLines.length);
  for (let i = 0; i < maxLen; i++) {
    const oldLine = oldLines[i];
    const newLine = newLines[i];

    if (oldLine === newLine) {
      result.push({ text: oldLine + "\n", type: "same" });
    } else {
      if (oldLine !== undefined) {
        result.push({ text: oldLine + "\n", type: "removed" });
      }
      if (newLine !== undefined) {
        result.push({ text: newLine + "\n", type: "added" });
      }
    }
  }

  return result;
}

function mergeAdjacentTokens(tokens: DiffToken[]): DiffToken[] {
  if (tokens.length === 0) return tokens;

  const merged: DiffToken[] = [tokens[0]];
  for (let i = 1; i < tokens.length; i++) {
    const prev = merged[merged.length - 1];
    if (prev.type === tokens[i].type) {
      prev.text += tokens[i].text;
    } else {
      merged.push({ ...tokens[i] });
    }
  }
  return merged;
}
