import { ItemCategory, ItemReport, MatchSuggestion } from '../types/findit';

export const SENSITIVE_CATEGORIES: ItemCategory[] = [
  'ID Cards & Badges',
  'Keys & Fobs',
  'Wallets & Payment Cards',
];

export const ALL_CATEGORIES: ItemCategory[] = [
  'Electronics & Audio',
  'Laptops & Tablets',
  'ID Cards & Badges',
  'Keys & Fobs',
  'Wallets & Payment Cards',
  'Bags & Apparel',
  'Water Bottles & Gear',
  'Books & Notes',
  'Other Valuables',
];

export function isSensitiveCategory(category: ItemCategory): boolean {
  return SENSITIVE_CATEGORIES.includes(category);
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

/**
 * Rule-based matching engine (FR-MATCH-01):
 * Computes score 0-100 using category, keyword overlap, time window, and location proximity.
 */
export function computeMatchScore(
  lostItem: ItemReport,
  foundItem: ItemReport
): { score: number; reasons: string[] } {
  if (lostItem.communityId !== foundItem.communityId) {
    return { score: 0, reasons: [] };
  }
  if (lostItem.type === foundItem.type) {
    return { score: 0, reasons: [] };
  }

  let score = 0;
  const reasons: string[] = [];

  // 1. Category match (35 pts)
  if (lostItem.category === foundItem.category) {
    score += 35;
    reasons.push(`Same category (${lostItem.category})`);
  }

  // 2. Keyword overlap in title & public description (40 pts)
  const lostTokens = tokenize(`${lostItem.title} ${lostItem.publicDescription}`);
  const foundTokens = tokenize(`${foundItem.title} ${foundItem.publicDescription}`);
  let overlap = 0;
  const matchedWords: string[] = [];
  lostTokens.forEach((word) => {
    if (foundTokens.has(word)) {
      overlap += 1;
      matchedWords.push(word);
    }
  });
  const unionSize = Math.max(1, Math.min(lostTokens.size, foundTokens.size));
  const keywordScore = Math.min(40, Math.round((overlap / unionSize) * 45));
  if (keywordScore > 0) {
    score += keywordScore;
    reasons.push(`Keyword overlap: ${matchedWords.slice(0, 3).join(', ')}`);
  }

  // 3. Location proximity (15 pts)
  if (lostItem.locationZone === foundItem.locationZone) {
    score += 15;
    reasons.push(`Same campus zone (${lostItem.locationZone})`);
  } else if (Math.abs(lostItem.approxDistanceKm - foundItem.approxDistanceKm) <= 1) {
    score += 8;
    reasons.push('Nearby zone (<1 km)');
  }

  // 4. Time window proximity (10 pts)
  const lostTime = new Date(lostItem.dateOccurred).getTime();
  const foundTime = new Date(foundItem.dateOccurred).getTime();
  const diffDays =
    Number.isNaN(lostTime) || Number.isNaN(foundTime)
      ? 999
      : Math.abs(foundTime - lostTime) / (1000 * 60 * 60 * 24);
  if (diffDays <= 2) {
    score += 10;
    reasons.push('Reported within 48h window');
  } else if (diffDays <= 7) {
    score += 5;
    reasons.push('Reported within 7 days');
  }

  return { score: Math.min(99, score), reasons };
}

export function findCandidateMatches(
  targetItem: ItemReport,
  allItems: ItemReport[],
  dismissedPairs: string[] = []
): MatchSuggestion[] {
  const excludedStatuses = new Set(['Returned', 'Closed', 'Expired', 'Removed']);
  const oppositeType = targetItem.type === 'lost' ? 'found' : 'lost';

  const candidates = allItems.filter(
    (item) =>
      item.communityId === targetItem.communityId &&
      item.type === oppositeType &&
      !excludedStatuses.has(item.status) &&
      item.id !== targetItem.id
  );

  const suggestions: MatchSuggestion[] = [];
  for (const candidate of candidates) {
    const pairKey =
      targetItem.type === 'lost'
        ? `${targetItem.id}::${candidate.id}`
        : `${candidate.id}::${targetItem.id}`;
    if (dismissedPairs.includes(pairKey)) continue;

    const lost = targetItem.type === 'lost' ? targetItem : candidate;
    const found = targetItem.type === 'found' ? targetItem : candidate;
    const { score, reasons } = computeMatchScore(lost, found);

    if (score >= 45) {
      suggestions.push({ lostItem: lost, foundItem: found, score, reasons });
    }
  }

  return suggestions.sort((a, b) => b.score - a.score).slice(0, 5);
}

/**
 * Safety detector for masked messaging (FR-MSG-03)
 */
export function detectUnsafeMessagePattern(text: string): 'phone' | 'link' | undefined {
  const phoneRegex = /(\+?\d[\d\s\-()]{7,}\d)/;
  const linkRegex = /(https?:\/\/|www\.|\.com\/|\.org\/|\.net\/)/i;
  if (phoneRegex.test(text)) return 'phone';
  if (linkRegex.test(text)) return 'link';
  return undefined;
}

